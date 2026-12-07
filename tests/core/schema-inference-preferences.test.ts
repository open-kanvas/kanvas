import {afterEach,it,expect} from 'vitest';
import type {Response} from 'express';
import {startHarness,type Harness} from './harness';
let h:Harness;afterEach(async()=>{await h?.close();});
it('infers overview device only behind current account authorization and preserves replay identity',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),svc=h.runtime.service,p={userId:owner.user!.id};
 const browser=await h.runtime.auth.issueBrowser(p.userId,{cookie:()=>{}} as unknown as Response),receiver={...p,browserId:browser.id};
 const device=await svc.devices.register(receiver,{installationId:'schema-window'},'Chrome/140'),w=await svc.devices.windows.register(receiver,device.id,'tab');
 const input={windowId:w.id,expectedVersion:0,requestId:'overview-alias'};
 await expect(svc.execute('kanvas.window.overview',input,{userId:other.user!.id})).rejects.toMatchObject({code:'NOT_FOUND'});
 await expect(svc.execute('kanvas.window.overview',{...input,windowId:'missing'},{userId:other.user!.id})).rejects.toMatchObject({code:'NOT_FOUND'});
 await expect(svc.execute('kanvas.window.overview',{...input,deviceId:'wrong'},p)).rejects.toMatchObject({code:'NOT_FOUND'});
 const before=await svc.store.get<any>('registered-window',w.id);
 await svc.store.put('registered-window',{...before,browserId:'stale-browser'});
 await expect(svc.execute('kanvas.window.overview',input,p)).rejects.toMatchObject({code:'NOT_FOUND'});
 await svc.store.put('registered-window',before);
 const session=await owner.session();
 for(const [id,scopes,sessionIds] of [['read',['read'],undefined],['selected',['read','publish'],[session.id]]] as const){await svc.store.put('token',{id,userId:p.userId,scopes,sessionIds,expiresAt:Date.now()+60000});await expect(svc.execute('kanvas.window.overview',input,{...p,tokenId:id})).rejects.toMatchObject({code:'FORBIDDEN'});}
 await expect(svc.execute('kanvas.window.overview',input,{...p,scopedSessionId:session.id})).rejects.toBeDefined();
 await expect(svc.execute('kanvas.window.overview',input,{...p,captureOnly:true})).rejects.toMatchObject({code:'FORBIDDEN'});
 const stream=await svc.devices.windows.stream(receiver,device.id,w.id,()=>{});
 try{
  const first=await svc.execute('kanvas.window.overview',input,p) as any;
  expect((await svc.execute('kanvas.window.overview',{...input,deviceId:device.id},p) as any).commandId).toBe(first.commandId);
  await expect(svc.execute('kanvas.window.overview',{...input,requestId:'fresh-stale'},p)).rejects.toMatchObject({code:'REVISION_CONFLICT'});
  await svc.store.put('token',{id:'revoked',userId:p.userId,scopes:['read','publish'],expiresAt:Date.now()+60000,revoked:true});
  await expect(svc.execute('kanvas.window.overview',input,{...p,tokenId:'revoked'})).rejects.toMatchObject({code:'UNAUTHORIZED'});
 }finally{stream.close();}
});
it('preferences request IDs deduplicate atomically without bypassing fresh authorization or CAS',async()=>{
 h=await startHarness();const owner=await h.account(),svc=h.runtime.service,p={userId:owner.user!.id};
 const args={requestId:'prefs',expectedRevision:0,overview:{showTitle:false}};
 const [first,concurrent]=await Promise.all([svc.execute('kanvas.preferences.update',args,p),svc.execute('kanvas.preferences.update',args,p)]);
 expect(concurrent).toEqual(first);
 expect(await svc.execute('kanvas.preferences.update',args,p)).toEqual(first);
 expect((await svc.execute('kanvas.preferences.read',{},p) as any).revision).toBe(1);
 const other=await h.account();
 expect((await svc.execute('kanvas.preferences.update',args,{userId:other.user!.id}) as any).id).toBe(other.user!.id);
 await svc.execute('kanvas.preferences.update',{requestId:'later',expectedRevision:1,overview:{showTitle:true}},p);
 expect(await svc.execute('kanvas.preferences.update',args,p)).toEqual(first);
 expect((await svc.execute('kanvas.preferences.read',{},p) as any).revision).toBe(2);
 await expect(svc.execute('kanvas.preferences.update',{...args,overview:{showTitle:true}},p)).rejects.toMatchObject({code:'REQUEST_ID_CONFLICT'});
 await expect(svc.execute('kanvas.preferences.update',{...args,requestId:'fresh'},p)).rejects.toMatchObject({code:'REVISION_CONFLICT'});
 await svc.store.put('token',{id:'prefs-read',userId:p.userId,scopes:['read'],expiresAt:Date.now()+60000});
 await expect(svc.execute('kanvas.preferences.update',args,{...p,tokenId:'prefs-read'})).rejects.toMatchObject({code:'FORBIDDEN'});
 const session=await owner.session();
 await svc.store.put('token',{id:'prefs-selected',userId:p.userId,scopes:['read','publish'],sessionIds:[session.id],expiresAt:Date.now()+60000});
 await expect(svc.execute('kanvas.preferences.update',args,{...p,tokenId:'prefs-selected'})).rejects.toMatchObject({code:'FORBIDDEN'});
 await svc.store.put('token',{id:'prefs-revoked',userId:p.userId,scopes:['read','publish'],expiresAt:Date.now()+60000,revoked:true});
 await expect(svc.execute('kanvas.preferences.update',args,{...p,tokenId:'prefs-revoked'})).rejects.toMatchObject({code:'UNAUTHORIZED'});
});
