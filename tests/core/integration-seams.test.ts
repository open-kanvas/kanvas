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

it('migration rolls back durable rows on failure, preserves populated report history and preexisting archive timestamps',async()=>{
 h=await startHarness();const owner=await h.account(),svc=h.runtime.service,p={userId:owner.user!.id},s=await owner.session(),store=svc.store;
 const report={id:'migration-report',sessionId:s.id,accountId:p.userId,authorId:p.userId,status:'open',revision:2,history:[{note:'Earlier revision',status:'open',actorId:p.userId,createdAt:'2026-12-01T00:00:00.000Z'}],description:'Exact private retained report'};
 await store.put('report',report);
 const endedAt='2026-12-01T00:00:00.000Z',archivedAt='2026-11-30T00:00:00.000Z';
 await store.put('session',{...s,endedAt,archivedAt});
 const monitoring={id:'migration-monitor',sessionId:s.id,status:'active',version:7,health:{status:'healthy',nextPollAt:'2099-01-01T00:00:00.000Z'},pollToken:'fixture',pollLeaseUntil:'2099-01-01T00:00:00.000Z'};await store.put('monitoring-job',monitoring);
 const beforeSession=await store.get('session',s.id,true),beforeAudit=await store.list('audit-event',s.id,true),beforeHistory=await store.list('recovery-history',s.id,true);
 const audit=vi.spyOn(svc.accounts,'audit').mockRejectedValueOnce(new Error('injected audit failure'));
 await expect(svc.archive.migrateEnded()).rejects.toThrow('injected audit failure');audit.mockRestore();
 expect(await store.get('session',s.id,true)).toEqual(beforeSession);expect(await store.get('monitoring-job',monitoring.id,true)).toEqual(monitoring);expect(await store.get('report',report.id,true)).toEqual(report);expect(await store.list('audit-event',s.id,true)).toEqual(beforeAudit);expect(await store.list('recovery-history',s.id,true)).toEqual(beforeHistory);
 expect(await svc.archive.migrateEnded()).toEqual({migrated:1});expect(await svc.archive.migrateEnded()).toEqual({migrated:0});
 expect(await store.get('session',s.id,true)).toMatchObject({archivedAt,legacyEndedAt:endedAt});expect(await store.get('session',s.id,true)).not.toHaveProperty('endedAt');expect(await store.get('report',report.id,true)).toEqual(report);
 const stopped=await store.get<any>('monitoring-job',monitoring.id,true);expect(stopped).toMatchObject({status:'stopped',version:8,health:{status:'stopped',stoppedReason:'session-ended'}});expect(stopped).not.toHaveProperty('pollToken');expect(stopped.health).not.toHaveProperty('nextPollAt');
 const priorAudit=await store.list<any>('audit-event',s.id,true);expect(priorAudit.filter(x=>x.type==='session.ended-migrated-to-archive')).toHaveLength(1);
 for(const principal of [{...p,captureOnly:true},{...p,scopedSessionId:s.id}])await expect(svc.reports.read(principal,{sessionId:s.id,allAccounts:false,status:'all',kind:'all',limit:10})).rejects.toBeDefined();
 const token=await h.runtime.auth.issueToken(p.userId,'revoked-review',['read','publish']);await store.put('token',{...token.token,revoked:true});await expect(svc.accounts.activity({...p,tokenId:token.token.id},{sessionId:s.id})).rejects.toBeDefined();
});
