import {it,expect} from 'vitest';
import {Store} from '../../src/server/store.js';
import {testDatabase,removeTestDatabase} from '../postgres.js';
import {migrateEndedPrestart} from '../../scripts/migrate-ended.js';
it('prestart preserves exact legacy config and unrelated rows, refuses active runtime/count mismatch, and second process is a no-op',async()=>{
 const options=testDatabase();let store=new Store(options);await store.ready;
 const endedAt='2026-12-01T00:00:00.000Z',session={id:'legacy',name:'Legacy',endedAt,revision:9,configRevision:7,updatedAt:'2026-11-01T00:00:00.000Z',config:{density:'compact',mode:'old',theme:'dark'},untouched:{value:1}};
 const fixtures=[['session',session],['report',{id:'r',sessionId:'legacy',history:[{revision:1,text:'Keep private'}],revision:2}],['display-history',{id:'h',sessionId:'legacy',view:{template:'game',data:{retained:true}}}],['device-privacy',{id:'p',locked:true}],['screen-enrollment',{id:'e',secretHash:'fixture-only'}],['update',{id:'u',status:'rendering'}],['monitoring-job',{id:'m',sessionId:'legacy',version:2,status:'active',health:{status:'healthy',nextPollAt:'2099-01-01T00:00:00.000Z'},pollToken:'fixture',pollLeaseUntil:'2099-01-01T00:00:00.000Z'}]] as const;
 for(const [kind,value] of fixtures)await store.put(kind,value);
 const before=await store.query('SELECT kind,id,value FROM documents ORDER BY kind,id');
 await store.claimRuntime();await expect(migrateEndedPrestart(options,1)).rejects.toThrow('owns this database');await store.close();
 await expect(migrateEndedPrestart(options,2)).rejects.toThrow('inventory changed');
 store=new Store(options);await store.ready;expect((await store.query('SELECT kind,id,value FROM documents ORDER BY kind,id')).rows).toEqual(before.rows);await store.close();
 try{
  expect(await migrateEndedPrestart(options,1)).toMatchObject({migrated:1,timersStarted:false,listenersStarted:false});
  // pg connection timers are allowed; no service/scheduler is ever constructed.
  store=new Store(options);await store.ready;
  const expected:any={...session,archivedAt:endedAt,legacyEndedAt:endedAt};delete expected.endedAt;
  expect(await store.rawGet('session','legacy')).toEqual(expected);
  expect((await store.list('recovery-history',undefined,true))).toEqual([]);
  for(const [kind,value] of fixtures)if(!['session','monitoring-job'].includes(kind))expect((await store.query<{value:string}>('SELECT value FROM documents WHERE kind=$1 AND id=$2',[kind,value.id])).rows[0].value).toBe(before.rows.find(row=>row.kind===kind&&row.id===value.id)!.value);
  expect(await store.rawGet('monitoring-job','m')).toMatchObject({version:3,status:'stopped',health:{stoppedReason:'session-ended'}});
  const docs=(await store.query('SELECT * FROM documents ORDER BY rowid')).rows,events=(await store.query('SELECT * FROM events ORDER BY event_id')).rows;
  await store.close();expect(await migrateEndedPrestart(options,0)).toMatchObject({migrated:0});
  store=new Store(options);await store.ready;expect((await store.query('SELECT * FROM documents ORDER BY rowid')).rows).toEqual(docs);expect((await store.query('SELECT * FROM events ORDER BY event_id')).rows).toEqual(events);
 }finally{await store.close();await removeTestDatabase(options);}
});

it('prestart refuses an uninitialized schema without creating it',async()=>{
 const options=testDatabase();await expect(migrateEndedPrestart(options,0)).rejects.toBeDefined();
 const pg=await import('pg'),client=new pg.default.Client({...options,options:'-c search_path=public,pg_catalog'});await client.connect();
 try{expect((await client.query('SELECT nspname FROM pg_namespace WHERE nspname=$1',[options.schema])).rowCount).toBe(0);}finally{await client.end();}
});
