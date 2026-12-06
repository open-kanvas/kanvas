import {afterEach,describe,it,expect,vi} from 'vitest';
import {startHarness,fact,type Harness} from './harness.js';
import {archiveOperations} from '../../src/server/mcp/operation-domains/archive.js';
let h:Harness;
afterEach(async()=>{vi.restoreAllMocks();await h?.close();});
describe('archive-first permanent removal',()=>{
 it('exposes strict archive, restore and delete schemas without alternate mutation paths',()=>{
  expect(archiveOperations.map(x=>x.name)).toEqual(['kanvas.archive.list','kanvas.archive.create','kanvas.archive.restore','kanvas.archive.delete']);
  for(const op of archiveOperations.filter(x=>x.name!=='kanvas.archive.list')){
   expect(op.schema.safeParse({resource:'session',sessionId:'session-id'}).success).toBe(true);
   expect(op.schema.safeParse({resource:'session',sessionId:'session-id',action:'delete'}).success).toBe(false);
   expect(op.schema.safeParse({resource:'session',sessionId:'session-id',unexpected:'approval'}).success).toBe(false);
  }
 });
 it.each(['session','display','view'] as const)('refuses active %s, permits archived deletion, and never archives implicitly',async resource=>{
  h=await startHarness();const owner=await h.account(),p={userId:owner.user!.id},s=await owner.session(),d=await owner.display(s.id);
  await owner.submit(s.id,[d.id],fact('Retained'));
  const view=(await h.runtime.service.history.list(await h.runtime.service.display(p,s.id,d.id))).entries.find(x=>x.template)!;
  const input={resource,sessionId:s.id,...(resource==='display'?{targetId:d.id}:resource==='view'?{targetId:view.id}:{})};
  const kind=resource==='view'?'display-history':resource,key=resource==='session'?s.id:resource==='display'?d.id:view.id;
  const archive=h.runtime.service.archive;
  await expect(archive.delete(p,input)).rejects.toMatchObject({code:'ARCHIVE_FIRST'});
  expect(await h.runtime.store.get(kind,key,true)).not.toHaveProperty('archivedAt');
  await archive.create(p,input);await archive.restore(p,input);
  await expect(archive.delete(p,input)).rejects.toMatchObject({code:'ARCHIVE_FIRST'});
  await archive.create(p,input);expect(await archive.delete(p,input)).toMatchObject({deleted:true,recoverable:false});
  expect(await h.runtime.store.get(kind,key,true)).toBeUndefined();
  await expect(archive.delete(p,input)).rejects.toBeDefined();
 });
 it('validates the whole mixed batch before removing any retained view',async()=>{
  h=await startHarness();const owner=await h.account(),p={userId:owner.user!.id},s=await owner.session(),d=await owner.display(s.id);
  for(const text of ['A','B','C'])await owner.submit(s.id,[d.id],fact(text));
  const ids=(await h.runtime.service.history.list(await h.runtime.service.display(p,s.id,d.id))).entries.filter(x=>x.template).map(x=>x.id);
  const archive=h.runtime.service.archive,input={resource:'view',sessionId:s.id,targetIds:ids.slice(0,2)};
  await expect(archive.create(p,{...input,targetIds:[ids[0],'missing']})).rejects.toBeDefined();
  expect((await archive.list(p,{})).items).toHaveLength(0);
  await archive.create(p,input);
  await expect(archive.delete(p,{...input,targetIds:[ids[0],ids[2]]})).rejects.toMatchObject({code:'ARCHIVE_FIRST'});
  expect(await h.runtime.store.get('display-history',ids[0],true)).toBeDefined();
  expect(await archive.delete(p,{...input,targetIds:[...input.targetIds].reverse()})).toMatchObject({deleted:true});
  expect(await h.runtime.store.get('display-history',ids[2],true)).toBeDefined();
 });
 it('preserves ownership, restricted-token boundaries and held display flags on refusal',async()=>{
  h=await startHarness();const owner=await h.account(),other=await h.account(),p={userId:owner.user!.id},s=await owner.session(),d=await owner.display(s.id),archive=h.runtime.service.archive;
  const stored:any=await h.runtime.store.get('display',d.id);stored.held=true;stored.lockdown=true;await h.runtime.store.put('display',stored);
  const input={resource:'display',sessionId:s.id,targetId:d.id};
  await archive.create(p,input);
  await expect(archive.delete({userId:other.user!.id},input)).rejects.toMatchObject({code:'NOT_FOUND'});
  await expect(archive.delete({...p,scopedSessionId:s.id},input)).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(await h.runtime.store.get('display',d.id,true)).toMatchObject({held:true,lockdown:true});
  expect(await archive.restore(p,input)).toMatchObject({archived:false});
 });
 it('serializes concurrent restoration and deletion without deleting a restored item',async()=>{
  h=await startHarness();const owner=await h.account(),p={userId:owner.user!.id},s=await owner.session(),archive=h.runtime.service.archive,input={resource:'session',sessionId:s.id};
  await archive.create(p,input);
  const results=await Promise.allSettled([archive.restore(p,input),archive.delete(p,input)]);
  // PostgreSQL lock acquisition order is not Promise invocation order. Both serial outcomes are safe.
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  if(results[0].status==='fulfilled'){
   expect(results[1]).toMatchObject({status:'rejected',reason:{code:'ARCHIVE_FIRST'}});
   expect(await h.runtime.store.get('session',s.id,true)).not.toHaveProperty('archivedAt');
  }else{
   expect(results[1].status).toBe('fulfilled');expect(await h.runtime.store.get('session',s.id,true)).toBeUndefined();
  }
 });
 it('rolls back all removals when a batch deletion fails mid-transaction',async()=>{
  h=await startHarness();const owner=await h.account(),p={userId:owner.user!.id},s=await owner.session(),d=await owner.display(s.id),archive=h.runtime.service.archive;
  for(const text of ['A','B'])await owner.submit(s.id,[d.id],fact(text));
  const ids=(await h.runtime.service.history.list(await h.runtime.service.display(p,s.id,d.id))).entries.filter(x=>x.template).map(x=>x.id).sort();
  const input={resource:'view',sessionId:s.id,targetIds:ids};await archive.create(p,input);
  const original=h.runtime.store.delete.bind(h.runtime.store);
  vi.spyOn(h.runtime.store,'delete').mockImplementation(async(kind,key)=>{if(kind==='display-history'&&key===ids[1])throw new Error('injected storage failure');return original(kind,key);});
  await expect(archive.delete(p,input)).rejects.toThrow('injected storage failure');
  for(const key of ids)expect(await h.runtime.store.get('display-history',key,true)).toHaveProperty('archivedAt');
 });
});
