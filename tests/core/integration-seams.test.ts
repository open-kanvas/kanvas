import {afterEach,it,expect,vi} from 'vitest';
import type {Response} from 'express';
import {startHarness,type Harness} from './harness.js';
let h:Harness;afterEach(async()=>{vi.restoreAllMocks();await h?.close();});
it('atomically combines preference retry receipts with history and owner-only propagation',async()=>{
 h=await startHarness();const owner=await h.account(),svc=h.runtime.service,p={userId:owner.user!.id};
 const propagation=vi.spyOn(svc.devices.windows,'preferencesChanged');
 const args={requestId:'integrated-preferences',expectedRevision:0,overview:{layout:'list',showMetadata:true}};
 const [first,again]=await Promise.all([svc.execute('kanvas.preferences.update',args,p),svc.execute('kanvas.preferences.update',args,p)]);
 expect(again).toEqual(first);expect(propagation).toHaveBeenCalledTimes(1);expect(propagation).toHaveBeenCalledWith(p.userId);
 const history=()=>svc.execute('kanvas.history.read',{kind:'preferences',limit:10},p) as Promise<any>;
 expect((await history()).entries.map((x:any)=>x.value.revision)).toEqual([0]);
 await svc.execute('kanvas.preferences.update',{requestId:'second',expectedRevision:1,overview:{showMetadata:false}},p);
 expect(await svc.execute('kanvas.preferences.update',args,p)).toEqual(first);
 expect((await history()).entries.map((x:any)=>x.value.revision)).toEqual([1,0]);expect(propagation).toHaveBeenCalledTimes(2);
 const before=await history();await expect(svc.store.atomic(async()=>{await svc.execute('kanvas.preferences.update',{requestId:'rollback',expectedRevision:2,overview:{showTitle:false}},p);throw new Error('rollback');})).rejects.toThrow('rollback');
 expect(await history()).toEqual(before);expect((await svc.execute('kanvas.preferences.read',{},p) as any).revision).toBe(2);
 await svc.execute('kanvas.preferences.update',{requestId:'rollback',expectedRevision:2,overview:{showTitle:false}},p);
 expect((await history()).entries.map((x:any)=>x.value.revision)).toEqual([2,1,0]);
});
it('inferred overview retains explicit WINDOW_OFFLINE and current authorization',async()=>{
 h=await startHarness();const owner=await h.account(),svc=h.runtime.service,p={userId:owner.user!.id};
 const browser=await h.runtime.auth.issueBrowser(p.userId,{cookie:()=>{}} as unknown as Response),receiver={...p,browserId:browser.id};
 const device=await svc.devices.register(receiver,{installationId:'integrated-offline'},'Chrome/140'),w=await svc.devices.windows.register(receiver,device.id,'tab');
 await expect(svc.execute('kanvas.window.overview',{windowId:w.id,requestId:'offline'},p)).rejects.toMatchObject({code:'WINDOW_OFFLINE'});
 const foreign=await h.account();await expect(svc.execute('kanvas.window.overview',{windowId:w.id,requestId:'foreign'},{userId:foreign.user!.id})).rejects.toMatchObject({code:'NOT_FOUND'});
});
