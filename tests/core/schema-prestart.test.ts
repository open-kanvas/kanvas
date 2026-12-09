import {readFileSync} from 'node:fs';
import {it,expect,vi} from 'vitest';
import pg from 'pg';
import {Store} from '../../src/server/store.js';
import {ACCOUNT_QUOTAS_CHECKSUM,verifyExistingDatabase} from '../../src/server/database-migrations.js';
import {testDatabase,removeTestDatabase} from '../postgres.js';
import {migrateSchemaPrestart,parseSchemaPrestartArguments} from '../../scripts/migrate-schema.js';

type Fixture=Awaited<ReturnType<typeof fixture>>;
async function fixture(version:2|3=2){
 const options=testDatabase(),store=new Store(options);await store.ready;await store.close();
 const client=new pg.Client({...options,options:'-c search_path='+options.schema+',pg_catalog'});await client.connect();
 // Deliberately old source spelling/data which historical migrations would mutate.
 await client.query("INSERT INTO users(id,username,display_name,password_hash) VALUES('u','fixture','Fixture','not-a-password')");
 await client.query("INSERT INTO members(session_id,user_id,role) VALUES('s','u','owner')");
 await client.query("INSERT INTO assets(id,bytes) VALUES('a',decode('00ff01','hex'))");
 await client.query("INSERT INTO requests(session_id,principal,request_id,digest,result_id,kind) VALUES('s','u','q','d','r','fixture')");
 await client.query("INSERT INTO request_metrics(hour,category,status,requests,duration_ms) VALUES('2026-12-01','fixture',200,7,13)");
 const docs=[['session','s','{ "id":"s", "endedAt":"2026-12-01T00:00:00Z", "config":{"updatePolicy":"passive","density":"compact"}, "decimal":1.00 }'],['game','g','{ "id":"g", "keep":true }'],['report','r','{ "id":"r", "scope":"old", "authorId":"u", "history":[{"text":"retain"}] }'],['monitoring-job','m','{"id":"m","status":"active","nextPollAt":"2099-01-01"}'],['screen-enrollment','e','{"id":"e","secretHash":"fixture"}']];
 for(const [kind,id,value] of docs)await client.query('INSERT INTO documents(kind,id,value) VALUES($1,$2,$3)',[kind,id,value]);
 await client.query("INSERT INTO events(event_id,event_type,properties) VALUES('ev','fixture','{\"keep\":true}')");
 if(version===2)await client.query('DROP TABLE account_usage_overrides; DROP TABLE account_tiers; DELETE FROM schema_migrations WHERE version=3');
 return {options,client,async close(){await client.end();await removeTestDatabase(options);}};
}
async function snapshot(f:Fixture){
 const tables=(await f.client.query("SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY tablename",[f.options.schema])).rows;
 const rows:Record<string,unknown>={};
 for(const {tablename} of tables)rows[tablename]=(await f.client.query('SELECT row_to_json(t)::text AS row FROM "'+tablename+'" t ORDER BY row_to_json(t)::text')).rows;
 const sequences=(await f.client.query('SELECT sequencename,last_value FROM pg_sequences WHERE schemaname=$1 ORDER BY sequencename',[f.options.schema])).rows;
 return {rows,sequences};
}
it('adds only quota tables/defaults and schema ledger 3, retaining every prior row and sequence exactly',async()=>{
 const f=await fixture();try{
  const before=await snapshot(f);
  expect(await migrateSchemaPrestart(f.options,2)).toEqual({mode:'schema-only',expected:2,from:2,to:3,migrated:true,timersStarted:false,listenersStarted:false});
  const after=await snapshot(f);
  expect(after.sequences).toEqual(before.sequences);
  expect(Object.keys(after.rows)).toEqual([...Object.keys(before.rows),'account_tiers','account_usage_overrides'].sort());
  for(const [table,rows] of Object.entries(before.rows))if(table!=='schema_migrations')expect(after.rows[table],table).toEqual(rows);
  expect((await f.client.query('SELECT row_to_json(t)::text AS row FROM schema_migrations t WHERE version<3 ORDER BY row_to_json(t)::text')).rows).toEqual(before.rows.schema_migrations);
  expect((await f.client.query('SELECT checksum FROM schema_migrations WHERE version=3')).rows).toEqual([{checksum:ACCOUNT_QUOTAS_CHECKSUM}]);
  expect((await f.client.query('SELECT * FROM account_tiers ORDER BY id')).rows).toEqual([
   {id:'admin',session_limit:null,views_per_session_limit:1000},
   {id:'early-access',session_limit:100,views_per_session_limit:1000},
   {id:'free',session_limit:null,views_per_session_limit:1000},
   {id:'paid',session_limit:null,views_per_session_limit:1000},
   {id:'trial',session_limit:10,views_per_session_limit:100}]);
  // Independently use the canonical verifier AFTER commit on another connection.
  const pool=new pg.Pool(f.options),check=await pool.connect();
  try{await verifyExistingDatabase(check,f.options.schema!);}finally{check.release();await pool.end();}
 }finally{await f.close();}
});
it('expected 3 is a genuine no-op preserving customized defaults, overrides and all ledgers',async()=>{
 const f=await fixture(3);try{
  await f.client.query("UPDATE account_tiers SET session_limit=37,views_per_session_limit=43 WHERE id='trial'; INSERT INTO account_tiers VALUES('custom',9,NULL); INSERT INTO account_usage_overrides VALUES('u',-1,17)");
  const before=await snapshot(f);
  for(let i=0;i<2;i++)expect(await migrateSchemaPrestart(f.options,3)).toMatchObject({migrated:false,from:3,to:3});
  expect(await snapshot(f)).toEqual(before);
  await expect(migrateSchemaPrestart(f.options,2)).rejects.toThrow('exact expected');
  expect(await snapshot(f)).toEqual(before);
 }finally{await f.close();}
});
it.each(['runtime','schema','write'])('refuses held %s advisory lock without writes and releases its other locks',async kind=>{
 const f=await fixture();try{
  const before=await snapshot(f),key='kanvas:'+kind+':'+f.options.schema;
  await f.client.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[key]);
  await expect(migrateSchemaPrestart(f.options,2)).rejects.toThrow(kind+' lock');
  expect(await snapshot(f)).toEqual(before);
  await f.client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[key]);
  expect(await migrateSchemaPrestart(f.options,2)).toMatchObject({migrated:true});
 }finally{await f.close();}
});
it('refuses a real active Store runtime owner',async()=>{
 const f=await fixture(3),owner=new Store(f.options,undefined,true);try{
  await owner.ready;await owner.claimRuntime();const before=await snapshot(f);
  await expect(migrateSchemaPrestart(f.options,3)).rejects.toThrow('runtime lock');
  expect(await snapshot(f)).toEqual(before);
 }finally{await owner.close();await f.close();}
});
it('refuses uninitialized schemas without creating them',async()=>{
 const options=testDatabase();await expect(migrateSchemaPrestart(options,2)).rejects.toThrow();
 const c=new pg.Client(options);await c.connect();try{
  expect((await c.query('SELECT nspname FROM pg_namespace WHERE nspname=$1',[options.schema])).rows).toEqual([]);
 }finally{await c.end();}
});
it.each([
 ['missing schema row','DELETE FROM schema_migrations WHERE version=1'],
 ['missing data row','DELETE FROM data_migrations WHERE version=2'],
 ['unknown schema row',"INSERT INTO schema_migrations(version,checksum) VALUES(99,'unknown')"],
 ['unknown data row',"INSERT INTO data_migrations(version,checksum) VALUES(99,'unknown')"],
 ['schema checksum drift',"UPDATE schema_migrations SET checksum='drift' WHERE version=2"],
 ['initial checksum drift',"UPDATE schema_migrations SET checksum='drift' WHERE version=1"],
 ['data checksum drift',"UPDATE data_migrations SET checksum='drift' WHERE version=1"],
 ['absent schema ledger','DROP TABLE schema_migrations'],
 ['absent data ledger','DROP TABLE data_migrations'],
])('refuses %s without changing any rows',async(_label,sql)=>{
 const f=await fixture();try{await f.client.query(sql);const before=await snapshot(f);
  await expect(migrateSchemaPrestart(f.options,2)).rejects.toThrow();expect(await snapshot(f)).toEqual(before);
 }finally{await f.close();}
});
it('rejects expected 3 against schema 2 and quota checksum drift against schema 3',async()=>{
 const f=await fixture();try{
  const before=await snapshot(f);await expect(migrateSchemaPrestart(f.options,3)).rejects.toThrow('exact expected');expect(await snapshot(f)).toEqual(before);
  await migrateSchemaPrestart(f.options,2);await f.client.query("UPDATE schema_migrations SET checksum='drift' WHERE version=3");
  const drift=await snapshot(f);await expect(migrateSchemaPrestart(f.options,3)).rejects.toThrow('exact expected');expect(await snapshot(f)).toEqual(drift);
 }finally{await f.close();}
});
it('rolls back partially executed quota DDL when the second table conflicts',async()=>{
 const f=await fixture();try{
  await f.client.query('CREATE TABLE account_usage_overrides(marker TEXT); INSERT INTO account_usage_overrides VALUES(\'do not touch\')');
  const before=await snapshot(f);
  await expect(migrateSchemaPrestart(f.options,2)).rejects.toThrow('already exists');
  expect(await snapshot(f)).toEqual(before);
  await f.client.query('DROP TABLE account_usage_overrides');expect(await migrateSchemaPrestart(f.options,2)).toMatchObject({migrated:true});
 }finally{await f.close();}
});
it('rolls back both new quota tables and seeds when the final ledger insert fails',async()=>{
 const f=await fixture();try{
  await f.client.query("CREATE FUNCTION refuse_quota_ledger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture ledger refusal'; END $$; CREATE TRIGGER refuse_quota_ledger BEFORE INSERT ON schema_migrations FOR EACH ROW EXECUTE FUNCTION refuse_quota_ledger()");
  const before=await snapshot(f);await expect(migrateSchemaPrestart(f.options,2)).rejects.toThrow('fixture ledger refusal');expect(await snapshot(f)).toEqual(before);
  await f.client.query('DROP TRIGGER refuse_quota_ledger ON schema_migrations');expect(await migrateSchemaPrestart(f.options,2)).toMatchObject({migrated:true});
 }finally{await f.close();}
});
it('has no service/store/monitoring imports or application interval/listener construction',async()=>{
 const source=readFileSync(new URL('../../scripts/migrate-schema.ts',import.meta.url),'utf8');
 expect(source).not.toMatch(/from ['"].*(?:store|service|monitoring|archive)\.js/);
 expect(source).not.toMatch(/\b(?:setInterval|setTimeout|listen|migrateDatabase|verifyExistingDatabase)\s*\(/);
 const f=await fixture(),timer=vi.spyOn(globalThis,'setInterval');try{
  await migrateSchemaPrestart(f.options,2);expect(timer).not.toHaveBeenCalled();
 }finally{timer.mockRestore();await f.close();}
});
it('accepts only explicit --apply --expected 2|3 and rejects unsafe API inputs before connecting',async()=>{
 expect(parseSchemaPrestartArguments(['--apply','--expected','2'])).toBe(2);
 expect(parseSchemaPrestartArguments(['--apply','--expected','3'])).toBe(3);
 for(const args of [[],['--expected','2'],['--apply'],['--apply','--expected','02'],['--apply','--expected','2.0'],['--apply','--expected','4'],['--apply','--expected','-1'],['--apply','--expected','NaN'],['--apply','--expected','2','extra'],['--expected','2','--apply']])expect(()=>parseSchemaPrestartArguments(args)).toThrow('Usage:');
 for(const expected of [0,1,4,NaN,2.1,'2',null])await expect(migrateSchemaPrestart({host:'/nonexistent'},expected as 2)).rejects.toThrow('Exact expected');
 await expect(migrateSchemaPrestart({schema:'public;DROP'},2)).rejects.toThrow('Invalid PostgreSQL schema');
});

it('holds runtime, schema and write guards for the entire in-flight DDL transaction',async()=>{
 const f=await fixture();let running:Promise<unknown>|undefined;
 try{
  // Keep its final ledger INSERT in flight, without adding application timers.
  await f.client.query("CREATE FUNCTION wait_quota_ledger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_advisory_xact_lock(56655,3); RETURN NEW; END $$; CREATE TRIGGER wait_quota_ledger BEFORE INSERT ON schema_migrations FOR EACH ROW EXECUTE FUNCTION wait_quota_ledger()");
  await f.client.query('SELECT pg_advisory_lock(56655,3)');
  running=migrateSchemaPrestart(f.options,2);
  // Wait for a database-observable blocking state, not a timing assumption.
  let blocked=false;
  for(let i=0;i<100;i++){
   const r=await f.client.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=56655 AND objid=3 AND NOT granted");
   if(r.rowCount){blocked=true;break;}
   await f.client.query('SELECT pg_sleep(0.01)');
  }
  expect(blocked).toBe(true);
  for(const kind of ['runtime','schema','write']){
   const r=await f.client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',['kanvas:'+kind+':'+f.options.schema]);
   expect(r.rows[0].locked,kind).toBe(false);
  }
  await f.client.query('SELECT pg_advisory_unlock(56655,3)');
  expect(await running).toMatchObject({migrated:true});
 }finally{
  await f.client.query('SELECT pg_advisory_unlock_all()');
  await running?.catch(()=>{});await f.close();
 }
});

it('connection loss during the final ledger insert rolls back all DDL and releases ownership',async()=>{
 const f=await fixture();let settled:Promise<unknown>|undefined;
 try{
  await f.client.query("CREATE FUNCTION wait_lost_connection() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_advisory_xact_lock(56655,4); RETURN NEW; END $$; CREATE TRIGGER wait_lost_connection BEFORE INSERT ON schema_migrations FOR EACH ROW EXECUTE FUNCTION wait_lost_connection()");
  const before=await snapshot(f);
  await f.client.query('SELECT pg_advisory_lock(56655,4)');
  settled=migrateSchemaPrestart(f.options,2).then(()=>null,error=>error);
  let pid:number|undefined;
  for(let i=0;i<100;i++){
   const r=await f.client.query("SELECT pid FROM pg_locks WHERE locktype='advisory' AND classid=56655 AND objid=4 AND NOT granted");
   if(r.rowCount){pid=r.rows[0].pid;break;}
   await f.client.query('SELECT pg_sleep(0.01)');
  }
  expect(pid).toBeDefined();
  await f.client.query('SELECT pg_terminate_backend($1)',[pid]);
  expect(await settled).toBeInstanceOf(Error);
  expect(await snapshot(f)).toEqual(before);
  await f.client.query('DROP TRIGGER wait_lost_connection ON schema_migrations; SELECT pg_advisory_unlock(56655,4)');
  expect(await migrateSchemaPrestart(f.options,2)).toMatchObject({migrated:true});
 }finally{
  await f.client.query('SELECT pg_advisory_unlock_all()');await settled;await f.close();
 }
});
