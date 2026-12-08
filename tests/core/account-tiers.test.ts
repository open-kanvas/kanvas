import {afterEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,fact,type Harness} from './harness.js';
import {accountUsageLimits} from '../../src/server/usage-limits.js';
import {Store} from '../../src/server/store.js';
import {testDatabase,removeTestDatabase} from '../postgres.js';
import {migrateDatabase,verifyExistingDatabase,ACCOUNT_QUOTAS_CHECKSUM} from '../../src/server/database-migrations.js';

describe('database-backed account quotas',()=>{
 let h:Harness|undefined;
 afterEach(async()=>{delete process.env.KANVAS_MAX_SESSIONS_PER_ACCOUNT;await h?.close();h=undefined;});
 it('seeds exact extensible defaults, preserves free, and never grants administration',async()=>{
  h=await startHarness();const a=await h.account(),p={userId:a.user!.id},store=h.runtime.store;
  process.env.KANVAS_MAX_SESSIONS_PER_ACCOUNT='1';
  expect(await accountUsageLimits(store,p.userId)).toEqual({tier:'trial',sessions:10,views:100});
  for(const [tier,sessions,views] of [['trial',10,100],['early-access',100,1000],['paid',Infinity,1000],['admin',Infinity,1000],['free',Infinity,1000]] as const){
   await store.put('account-tier',{id:p.userId,tier});
   expect(await accountUsageLimits(store,p.userId)).toEqual({tier,sessions,views});
   expect(await h.runtime.service.accounts.isServiceAdmin(p)).toBe(false);
  }
  await store.query("INSERT INTO account_tiers VALUES('paid-team',300,4000)");
  await store.put('account-tier',{id:p.userId,tier:'paid-team'});
  expect(await accountUsageLimits(store,p.userId)).toEqual({tier:'paid-team',sessions:300,views:4000});
  await store.put('account-tier',{id:p.userId,tier:'unknown'});
  expect(await accountUsageLimits(store,p.userId)).toEqual({tier:'trial',sessions:10,views:100});
  await store.put('account-tier',{id:p.userId,tier:{unexpected:true}});
  expect(await accountUsageLimits(store,p.userId)).toEqual({tier:'trial',sessions:10,views:100});
 });
 it('resolves independent nullable, finite, zero and explicitly unlimited overrides live',async()=>{
  h=await startHarness();const a=await h.account(),b=await h.account(),store=h.runtime.store,u=a.user!.id;
  await store.query('INSERT INTO account_usage_overrides VALUES($1,NULL,250)',[u]);
  expect(await accountUsageLimits(store,u)).toEqual({tier:'trial',sessions:10,views:250});
  expect((await accountUsageLimits(store,b.user!.id)).views).toBe(100);
  await store.query("UPDATE account_tiers SET session_limit=12,views_per_session_limit=101 WHERE id='trial'");
  expect(await accountUsageLimits(store,u)).toEqual({tier:'trial',sessions:12,views:250});
  await store.query('UPDATE account_usage_overrides SET session_limit=-1,views_per_session_limit=NULL WHERE user_id=$1',[u]);
  expect(await accountUsageLimits(store,u)).toEqual({tier:'trial',sessions:Infinity,views:101});
  await store.put('account-tier',{id:u,tier:'paid'});
  await store.query('UPDATE account_usage_overrides SET session_limit=0,views_per_session_limit=-1 WHERE user_id=$1',[u]);
  expect(await accountUsageLimits(store,u)).toEqual({tier:'paid',sessions:0,views:Infinity});
  expect(await h.runtime.service.execute('kanvas.account.details',{}, {userId:u})).toMatchObject({tier:'paid',quotaExempt:false,limits:{sessions:0,retainedViewsPerSession:null}});
  await expect(h.runtime.service.createSession({userId:u},'Denied')).rejects.toMatchObject({code:'SESSION_LIMIT_REACHED'});
  for(const column of ['session_limit','views_per_session_limit'])await expect(store.query('UPDATE account_usage_overrides SET '+column+'=-2 WHERE user_id=$1',[u])).rejects.toBeDefined();
  await expect(store.query("UPDATE account_tiers SET session_limit=-1 WHERE id='trial'")).rejects.toBeDefined();
  await expect(store.query("INSERT INTO account_usage_overrides(user_id) VALUES('missing-user')")).rejects.toBeDefined();
  await store.query('DELETE FROM account_usage_overrides WHERE user_id=$1',[u]);
  expect(await accountUsageLimits(store,u)).toEqual({tier:'paid',sessions:Infinity,views:1000});
 });
 it('atomically admits only the last session slot across concurrent requests',async()=>{
  h=await startHarness();const a=await h.account(),p={userId:a.user!.id},store=h.runtime.store;
  await store.query('INSERT INTO account_usage_overrides VALUES($1,1,NULL)',[p.userId]);
  const results=await Promise.allSettled(Array.from({length:6},(_,i)=>h!.runtime.service.createSession(p,'Concurrent '+i)));
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect(results.filter(r=>r.status==='rejected').map(r=>(r as PromiseRejectedResult).reason.code)).toEqual(Array(5).fill('SESSION_LIMIT_REACHED'));
  expect((await h.runtime.service.sessionUsage(p.userId)).active).toBe(1);
 });
 it('atomically reserves concurrent publications and preserves over-limit history after lowering quota',async()=>{
  h=await startHarness();const a=await h.account(),p={userId:a.user!.id},s=await a.session(),d=await a.display(s.id),store=h.runtime.store;
  await store.query('INSERT INTO account_usage_overrides VALUES($1,NULL,1)',[p.userId]);
  const results=await Promise.allSettled(Array.from({length:6},(_,i)=>h!.runtime.service.submit(p,{sessionId:s.id,displayIds:[d.id],requestId:randomUUID(),view:fact('Concurrent '+i)})));
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect(results.filter(r=>r.status==='rejected').map(r=>(r as PromiseRejectedResult).reason.code)).toEqual(Array(5).fill('VIEW_LIMIT_REACHED'));
  const update=(results.find(r=>r.status==='fulfilled') as PromiseFulfilledResult<any>).value;
  await a.settle(s.id,update.requestId);
  expect(await h.runtime.service.history.retainedCount(s.id)).toBe(1);
  const before=await store.list('display-history',s.id,true);
  await store.query('UPDATE account_usage_overrides SET views_per_session_limit=0 WHERE user_id=$1',[p.userId]);
  await expect(h.runtime.service.submit(p,{sessionId:s.id,displayIds:[d.id],requestId:randomUUID(),view:fact('No room')})).rejects.toMatchObject({code:'VIEW_LIMIT_REACHED',limitDetails:{limit:0,used:1,tier:'trial'}});
  expect(await store.list('display-history',s.id,true)).toEqual(before);
  expect((await h.runtime.service.history.list(await h.runtime.service.display(p,s.id,d.id))).limits.entries).toBe(0);
  await store.query('UPDATE account_usage_overrides SET views_per_session_limit=-1 WHERE user_id=$1',[p.userId]);
  await a.submit(s.id,[d.id],fact('Unlimited override'));
  expect(await h.runtime.service.history.retainedCount(s.id)).toBe(2);
  expect((await h.runtime.service.history.list(await h.runtime.service.display(p,s.id,d.id))).limits.entries).toBeNull();
 });

 it('uses the owner quota for editors and atomically limits direct history append across pools',async()=>{
  h=await startHarness();const owner=await h.account(),editor=await h.account(),p={userId:owner.user!.id},s=await owner.session(),d=await owner.display(s.id),store=h.runtime.store;
  await store.query('INSERT INTO members(session_id,user_id,role) VALUES($1,$2,$3)',[s.id,editor.user!.id,'editor']);
  await store.put('account-tier',{id:editor.user!.id,tier:'admin'});
  await store.query('INSERT INTO account_usage_overrides VALUES($1,NULL,0)',[p.userId]);
  await expect(h.runtime.service.submit({userId:editor.user!.id},{sessionId:s.id,displayIds:[d.id],requestId:randomUUID(),view:fact('Editor')})).rejects.toMatchObject({code:'VIEW_LIMIT_REACHED',limitDetails:{tier:'trial',limit:0}});
  await store.query('UPDATE account_usage_overrides SET views_per_session_limit=1 WHERE user_id=$1',[p.userId]);
  const peer=new Store(h.database);await peer.ready;
  try{
   const {DisplayHistory}=await import('../../src/server/display-history.js');const second=new DisplayHistory(peer);
   await h.runtime.service.history.ensure(await h.runtime.service.display(p,s.id,d.id));
   const display=await h.runtime.service.display(p,s.id,d.id);
   const results=await Promise.allSettled(Array.from({length:6},(_,i)=>(i%2?second:h!.runtime.service.history).record({...display,revision:display.revision+i+1,view:fact('Direct '+i)},'edit')));
   expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
   expect(results.filter(r=>r.status==='rejected').map(r=>(r as PromiseRejectedResult).reason.code)).toEqual(Array(5).fill('VIEW_LIMIT_REACHED'));
   expect(await second.retainedCount(s.id)).toBe(1);
  }finally{await peer.close();}
 });

 it('enforces the default trial hundredth view and preserves all content after a tier reduction',async()=>{
  h=await startHarness();const a=await h.account(),p={userId:a.user!.id},s=await a.session(),d=await a.display(s.id),store=h.runtime.store;
  await a.submit(s.id,[d.id],fact('First'));
  await store.query("INSERT INTO documents(kind,id,session_id,value) SELECT 'display-history','trial-'||n,$1::text,json_build_object('id','trial-'||n,'sessionId',$1::text,'displayId',$2::text,'revision',n,'view',json_build_object('version',1,'template','fact','data',json_build_object('text','retained')),'createdAt','2026-12-07T00:00:00Z','reason','fixture')::text FROM generate_series(1,98) n",[s.id,d.id]);
  await a.submit(s.id,[d.id],fact('Hundredth'));
  expect(await h.runtime.service.history.retainedCount(s.id)).toBe(100);
  await expect(h.runtime.service.submit(p,{sessionId:s.id,displayIds:[d.id],requestId:randomUUID(),view:fact('101')})).rejects.toMatchObject({code:'VIEW_LIMIT_REACHED',limitDetails:{limit:100,used:100,tier:'trial'}});
  await store.put('account-tier',{id:p.userId,tier:'early-access'});await a.submit(s.id,[d.id],fact('101 allowed'));
  await store.put('account-tier',{id:p.userId,tier:'trial'});
  await expect(h.runtime.service.submit(p,{sessionId:s.id,displayIds:[d.id],requestId:randomUUID(),view:fact('102')})).rejects.toMatchObject({code:'VIEW_LIMIT_REACHED',limitDetails:{limit:100,used:101}});
  const current=await h.runtime.service.display(p,s.id,d.id);expect(current.view?.data.text).toBe('101 allowed');
  for(const mode of ['ready','black','white','empty'] as const)await h.runtime.service.clear(p,s.id,[d.id],randomUUID(),mode);
  expect(await h.runtime.service.history.retainedCount(s.id)).toBe(101);
 });

 it('refuses missing trial configuration and keeps existing sessions when a limit is lowered',async()=>{
  h=await startHarness();const a=await h.account(),p={userId:a.user!.id},store=h.runtime.store;
  const one=await a.session('one'),two=await a.session('two');
  await store.query('INSERT INTO account_usage_overrides VALUES($1,1,NULL)',[p.userId]);
  await expect(h.runtime.service.createSession(p,'blocked')).rejects.toMatchObject({code:'SESSION_LIMIT_REACHED',limitDetails:{used:2,limit:1}});
  expect((await h.runtime.service.sessions(p)).map(x=>x.id)).toEqual(expect.arrayContaining([one.id,two.id]));
  await store.query("DELETE FROM account_tiers WHERE id='trial'");
  await expect(accountUsageLimits(store,p.userId)).rejects.toMatchObject({code:'QUOTA_CONFIGURATION_UNAVAILABLE'});
  expect((await h.runtime.service.sessions(p)).map(x=>x.id)).toEqual(expect.arrayContaining([one.id,two.id]));
 });

 it('restoring competes atomically with creation for the remaining session slot',async()=>{
  h=await startHarness();const a=await h.account(),p={userId:a.user!.id},s=await a.session(),store=h.runtime.store;
  await h.runtime.service.execute('kanvas.archive.create',{resource:'session',sessionId:s.id},p);
  await store.query('INSERT INTO account_usage_overrides VALUES($1,1,NULL)',[p.userId]);
  const results=await Promise.allSettled([h.runtime.service.execute('kanvas.archive.restore',{resource:'session',sessionId:s.id},p),h.runtime.service.createSession(p,'Competing create')]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect(results.filter(r=>r.status==='rejected').map(r=>(r as PromiseRejectedResult).reason.code)).toEqual(['SESSION_LIMIT_REACHED']);
  expect((await h.runtime.service.sessionUsage(p.userId)).active).toBe(1);
  expect(await store.get('session',s.id,true)).toBeDefined();
 });
});

describe('quota migration upgrade and failure safety',()=>{
 it('upgrades v2 atomically, preserves legacy documents, keeps edits on retry, and rejects checksum drift',async()=>{
  const options=testDatabase(),store=new Store(options);await store.ready;
  try{
   await store.query("INSERT INTO users(id,username,display_name,password_hash) VALUES('legacy','legacy','Legacy','not-a-login')");
   await store.put('account-tier',{id:'legacy',tier:'free'});
   await store.put('session',{id:'legacy-session',ownerId:'legacy',custom:'preserve exactly'});
   const before=(await store.query('SELECT kind,id,value FROM documents ORDER BY rowid')).rows;
   const client=await store.pool.connect();
   try{
    await client.query('BEGIN');await client.query('DROP TABLE account_usage_overrides,account_tiers');await client.query('DELETE FROM schema_migrations WHERE version=3');await client.query('COMMIT');
    // Deliberate migration failure: the first CREATE succeeds but the second conflicts.
    await client.query('CREATE TABLE account_usage_overrides(marker text)');
    await expect(migrateDatabase(client,options.schema!)).rejects.toBeDefined();
    expect((await client.query("SELECT to_regclass('account_tiers') AS relation")).rows[0].relation).toBeNull();
    expect((await client.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r=>r.version)).toEqual([1,2]);
    expect((await client.query('SELECT kind,id,value FROM documents ORDER BY rowid')).rows).toEqual(before);
    await client.query('DROP TABLE account_usage_overrides');
    await migrateDatabase(client,options.schema!);
    expect((await client.query('SELECT kind,id,value FROM documents ORDER BY rowid')).rows).toEqual(before);
    expect(await accountUsageLimits(store,'legacy')).toEqual({tier:'free',sessions:Infinity,views:1000});
    await client.query("UPDATE account_tiers SET session_limit=42 WHERE id='trial'");
    await client.query("INSERT INTO account_usage_overrides VALUES('legacy',7,77)");
    await migrateDatabase(client,options.schema!);await verifyExistingDatabase(client,options.schema!);
    expect((await client.query("SELECT session_limit FROM account_tiers WHERE id='trial'")).rows[0].session_limit).toBe(42);
    expect(await accountUsageLimits(store,'legacy')).toEqual({tier:'free',sessions:7,views:77});
    await client.query("UPDATE schema_migrations SET checksum='invalid' WHERE version=3");
    await expect(migrateDatabase(client,options.schema!)).rejects.toThrow('Account quota schema differs');
    await client.query('UPDATE schema_migrations SET checksum=$1 WHERE version=3',[ACCOUNT_QUOTAS_CHECKSUM]);
    // A transactionally rolled back operator change never changes resolved quotas.
    await client.query('BEGIN');await client.query("UPDATE account_tiers SET session_limit=99 WHERE id='trial'");await client.query('ROLLBACK');
    expect((await client.query("SELECT session_limit FROM account_tiers WHERE id='trial'")).rows[0].session_limit).toBe(42);
   }finally{client.release();}
  }finally{await store.close();await removeTestDatabase(options);}
 });

 it('serializes concurrent schema upgrades and exercises reversible additive DDL without touching old rows',async()=>{
  const options=testDatabase(),store=new Store(options);await store.ready;
  const client=await store.pool.connect();
  try{
   await store.put('account-tier',{id:'preserved-free',tier:'free'});
   const before=(await client.query('SELECT * FROM documents ORDER BY rowid')).rows;
   await client.query('BEGIN');await client.query('DROP TABLE account_usage_overrides,account_tiers');await client.query('DELETE FROM schema_migrations WHERE version=3');await client.query('COMMIT');
   const peers=await Promise.all([store.pool.connect(),store.pool.connect()]);
   try{await Promise.all(peers.map(c=>migrateDatabase(c,options.schema!)));}finally{peers.forEach(c=>c.release());}
   expect((await client.query('SELECT count(*)::int AS n FROM schema_migrations WHERE version=3')).rows[0].n).toBe(1);
   expect((await client.query('SELECT count(*)::int AS n FROM account_tiers')).rows[0].n).toBe(5);
   // Down-DDL failure rolls back both drops and the ledger removal.
   await client.query('BEGIN');await client.query('DROP TABLE account_usage_overrides,account_tiers');await client.query('DELETE FROM schema_migrations WHERE version=3');await client.query('ROLLBACK');
   await verifyExistingDatabase(client,options.schema!);
   expect((await client.query('SELECT * FROM documents ORDER BY rowid')).rows).toEqual(before);
   // Actual disposable down/up cycle preserves legacy rows, and reseeds defaults.
   await client.query('BEGIN');await client.query('DROP TABLE account_usage_overrides,account_tiers');await client.query('DELETE FROM schema_migrations WHERE version=3');await client.query('COMMIT');
   expect((await client.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map(r=>r.version)).toEqual([1,2]);
   expect((await client.query('SELECT * FROM documents ORDER BY rowid')).rows).toEqual(before);
   await migrateDatabase(client,options.schema!);
   expect(await accountUsageLimits(store,'preserved-free')).toEqual({tier:'free',sessions:Infinity,views:1000});
  }finally{client.release();await store.close();await removeTestDatabase(options);}
 });
});
