import {afterEach,expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,success,fact,type Harness} from './harness.js';
let h:Harness;afterEach(async()=>{await h?.close();});
it('keeps a live same-session inset across host publication and history without adding history for settings',async()=>{
 h=await startHarness();const owner=await h.account(),s=await owner.session(),a=await owner.display(s.id,'Host'),b=await owner.display(s.id,'Inset'),svc=h.runtime.service,p={userId:owner.user!.id};
 await owner.submit(s.id,[a.id],fact('Host first'));await owner.submit(s.id,[b.id],fact('Inset first'));
 const history=await svc.displayHistory(p,s.id,a.id),before=await svc.display(p,s.id,a.id);
 const args={sessionId:s.id,displayId:a.id,sourceDisplayId:b.id,requestId:randomUUID(),position:'bottom-right',size:'small'};
 const result=await svc.execute('kanvas.display.pip.update',args,p);
 expect(await svc.execute('kanvas.display.pip.update',args,p)).toEqual(result);
 expect((await svc.display(p,s.id,a.id)).revision).toBe(before.revision);expect(await svc.displayHistory(p,s.id,a.id)).toEqual(history);
 await owner.submit(s.id,[a.id],fact('Host second'));await owner.submit(s.id,[b.id],fact('Inset live update'));
 const inset=success(await owner.request<any>('GET', '/api/sessions/'+s.id+'/displays/'+a.id+'/picture-in-picture'));
 expect(inset.source.view.data.text).toBe('Inset live update');expect(inset.settings.sourceDisplayId).toBe(b.id);
 await svc.execute('kanvas.display.navigate',{sessionId:s.id,displayIds:[a.id],requestId:randomUUID(),direction:'back'},p);
 expect((await svc.display(p,s.id,a.id)).pictureInPicture?.sourceDisplayId).toBe(b.id);
 await svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:a.id,requestId:randomUUID(),x:.98,y:.98,width:.95},p);
 expect((await svc.display(p,s.id,a.id)).pictureInPicture).toMatchObject({x:.98,y:.98,width:.95});
 await svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:a.id,requestId:randomUUID(),sourceDisplayId:null},p);
 expect((await svc.display(p,s.id,a.id)).pictureInPicture).toBeUndefined();
});
it('denies cycles, nested relationships, cross-session sources, other accounts and held mutations',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),s=await owner.session(),foreign=await owner.session(),a=await owner.display(s.id),b=await owner.display(s.id),c=await owner.display(s.id),x=await owner.display(foreign.id),svc=h.runtime.service,p={userId:owner.user!.id};
 const set=(host:string,source:string,principal=p)=>svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:host,sourceDisplayId:source,requestId:randomUUID()},principal);
 await expect(set(a.id,a.id)).rejects.toThrow(/cycle/);await expect(set(a.id,x.id)).rejects.toThrow(/unavailable/);await expect(set(a.id,b.id,{userId:other.user!.id})).rejects.toThrow();
 await set(a.id,b.id);await expect(set(b.id,a.id)).rejects.toThrow(/nest/);await expect(set(b.id,c.id)).rejects.toThrow(/nest/);await expect(set(c.id,a.id)).rejects.toThrow(/nest/);
 await svc.updateDisplay(p,s.id,a.id,{held:true});await expect(set(a.id,c.id)).rejects.toThrow(/hold/);
 expect((await other.request('GET','/api/sessions/'+s.id+'/displays/'+a.id+'/picture-in-picture')).status).not.toBe(200);
});
it('publishes genuine gallery paging counts and receipts without changing history',async()=>{
 h=await startHarness();const owner=await h.account(),s=await owner.session(),a=await owner.display(s.id),gallery=await owner.display(s.id),svc=h.runtime.service,p={userId:owner.user!.id};
 await owner.submit(s.id,[a.id],fact('Original'));
 const original=(await svc.history.frames(await svc.display(p,s.id,a.id))).find(e=>e.view)!;
 // Synthetic history fixture: 50 independent retained rows in this isolated schema.
 const entries=[];for(let i=0;i<50;i++){const id=randomUUID();entries.push(id);await svc.store.put('display-history',{...original,id,revision:i+1,view:fact('Retained '+i)});}
 await svc.store.put('display-timeline',{id:a.id,sessionId:s.id,entries,cursor:49});
 await owner.submit(s.id,[gallery.id],{version:1,template:'overview',data:{}});

 expect((await svc.navigation.read(p,{sessionId:s.id,displayId:gallery.id})).capabilities).toMatchObject({paging:true,pageCount:2});
 await svc.updateDisplay(p,s.id,gallery.id,{held:true});
 const history=await svc.displayHistory(p,s.id,gallery.id);
 const command=await svc.navigation.control(p,{sessionId:s.id,displayId:gallery.id,requestId:randomUUID(),navigation:{action:'page',page:2}});
 expect((await svc.navigation.read(p,{sessionId:s.id,displayId:gallery.id})).state.page).toBe(2);
 expect(await svc.displayHistory(p,s.id,gallery.id)).toEqual(history);
 await expect(svc.navigation.control(p,{sessionId:s.id,displayId:gallery.id,requestId:randomUUID(),navigation:{action:'page',page:3}})).rejects.toThrow(/between 1 and 2/);
});
it('retires account-mode publishing and Home entry without deleting legacy personal history',async()=>{
 h=await startHarness();const owner=await h.account(),svc=h.runtime.service,p={userId:owner.user!.id},s=await owner.session('Preserved home history'),d=await owner.display(s.id);
 const raw={...(await svc.display(p,s.id,d.id)),view:{version:1,template:'overview',data:{scope:'account'}},revision:1};
 await svc.store.put('display',raw);await svc.store.put('account-entry',{id:p.userId,sessionId:s.id,displayId:d.id});
 const start=await svc.startPage(p);expect(start).not.toHaveProperty('entry');expect(start.homeUrl).toBe(svc.publicUrl+'/');
 expect((await svc.display(p,s.id,d.id)).view?.data.text).toContain('Home is now');
 expect(await svc.store.get('account-entry',p.userId)).toBeTruthy();
 expect((await svc.store.query<{scope:string}>("SELECT value::jsonb#>>'{view,data,scope}' AS scope FROM documents WHERE kind='display' AND id=$1",[d.id])).rows[0].scope).toBe('account');
 const {overviewDataSchema}=await import('../../src/shared/overview-schema.js');expect(overviewDataSchema.safeParse({scope:'account'}).success).toBe(false);expect(overviewDataSchema.parse({}).showMetadata).toBe(false);
});
it('limits paired receivers to attached inset content and referenced assets, revoking both when detached',async()=>{
 h=await startHarness();const owner=await h.account(),s=await owner.session(),a=await owner.display(s.id),b=await owner.display(s.id),svc=h.runtime.service,p={userId:owner.user!.id};
 // A blank host may still display an authorized inset and its referenced media.
 const assetId=randomUUID(),asset={id:assetId,sessionId:s.id,url:'/api/assets/'+assetId};
 const source=await svc.display(p,s.id,b.id);source.view={version:1,template:'image',data:{images:[{url:asset.url}]}};await svc.store.put('display',source);
 const browserId=randomUUID(),pairingId=randomUUID(),expiresAt=Date.now()+60000;
 await svc.store.put('browser',{id:browserId,userId:p.userId,scopedSessionId:s.id,scopedDisplayId:a.id,pairingId,expiresAt});
 await svc.store.put('pairing',{id:pairingId,status:'approved',ownerId:p.userId,sessionId:s.id,displayId:a.id,browserSessionId:browserId,grantExpiresAt:expiresAt});
 const receiver={...p,browserId,pairingId,scopedSessionId:s.id,scopedDisplayId:a.id};
 const {pairedDisplayAllowsAsset}=await import('../../src/server/access-flows.js');
 const {pictureContent}=await import('../../src/server/picture-in-picture.js');
 expect(await pairedDisplayAllowsAsset(svc.store,receiver,asset)).toBe(false);
 await svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:a.id,sourceDisplayId:b.id,requestId:randomUUID()},p);
 expect(await pairedDisplayAllowsAsset(svc.store,receiver,asset)).toBe(true);
 await expect(svc.display(receiver,s.id,b.id)).rejects.toThrow(/unavailable/);
 await svc.store.put('browser',{id:browserId,userId:p.userId,scopedSessionId:s.id,scopedDisplayId:a.id,pairingId,expiresAt,captureOnly:true});
 expect(await pictureContent(svc,{...receiver},s.id,a.id)).toBeNull();
 await svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:a.id,sourceDisplayId:null,requestId:randomUUID()},p);
 expect(await pairedDisplayAllowsAsset(svc.store,receiver,asset)).toBe(false);
});

it('readmits held inset monitor requests after detaching instead of leaking the arriving event',async()=>{
 h=await startHarness();const o=await h.account(),s=await o.session(),a=await o.display(s.id),b=await o.display(s.id),svc=h.runtime.service,p={userId:o.user!.id};
 const stream:any=await svc.execute('kanvas.monitor.stream.create',{sessionId:s.id,name:'Inset stream',requestId:randomUUID()},p);
 await o.submit(s.id,[b.id],{version:1,template:'monitor-stream',data:{streamId:stream.streamId}});
 await svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:a.id,sourceDisplayId:b.id,requestId:randomUUID()},p);
 const path='/api/sessions/'+s.id+'/displays/'+a.id+'/picture-in-picture/monitor-stream?streamId='+stream.streamId;
 expect(success(await o.request<any>('GET',path)).status.state).toBe('active');
 const pending=o.request<any>('GET',path+'&wait=1');await vi.waitFor(()=>expect((svc.monitorStreams as any).waiting).toBe(1));
 await svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:a.id,sourceDisplayId:null,requestId:randomUUID()},p);
 const sent=await fetch(h.baseUrl+new URL(stream.postUrl).pathname,{method:'POST',headers:{host:'127.0.0.1','content-type':'application/json'},body:JSON.stringify({source:'test',event:'PRIVATE-INSET-SENTINEL'})});expect(sent.status).toBe(202);
 const answer=await pending;expect(answer.status).toBe(404);expect(answer.text).not.toContain('PRIVATE-INSET-SENTINEL');expect((svc.monitorStreams as any).waiting).toBe(0);
});

it('routes source playback through authorized hosts with bounded fanout, acknowledgments and stale guards',async()=>{
 h=await startHarness();const o=await h.account(),other=await h.account(),s=await o.session(),a=await o.display(s.id),b=await o.display(s.id),c=await o.display(s.id),svc=h.runtime.service,p={userId:o.user!.id};
 const {pictureContent,acknowledgePictureVideo}=await import('../../src/server/picture-in-picture.js');
 const set=(host:string,source:string|null)=>svc.execute('kanvas.display.pip.update',{sessionId:s.id,displayId:host,sourceDisplayId:source,requestId:randomUUID()},p);
 await o.submit(s.id,[b.id],{version:1,template:'video',data:{url:'https://example.com/video.mp4'}});
 await set(a.id,b.id);await set(c.id,b.id);
 const events:any[]=[];const unsubscribe=svc.onEvent(event=>{events.push(event);});
 const issue=(action='pause')=>svc.videoControl(p,{sessionId:s.id,displayId:b.id,requestId:randomUUID(),command:{action}});
 const state={status:'applied',currentTime:0,paused:true,muted:false,fullscreen:false,volume:1,playbackRate:1};
 const cmd=await issue();expect(events.some(e=>e.displayId===a.id&&e.type==='update')).toBe(true);expect(events.some(e=>e.displayId===c.id&&e.type==='update')).toBe(true);unsubscribe();
 expect((await pictureContent(svc,p,s.id,a.id))?.source.videoCommand?.id).toBe(cmd.id);
 expect((await svc.video.get(await svc.display(p,s.id,b.id),cmd.id))?.status).toBe('pending');
 const first=await acknowledgePictureVideo(svc,p,s.id,a.id,b.id,cmd.id,state);expect(first.status).toBe('applied');
 // One receiver cannot swallow the command before another host polls it.
 expect((await pictureContent(svc,p,s.id,c.id))?.source.videoCommand?.id).toBe(cmd.id);
 expect(await acknowledgePictureVideo(svc,p,s.id,c.id,b.id,cmd.id,{...state,status:'failed'})).toEqual(first);
 expect(await acknowledgePictureVideo(svc,p,s.id,a.id,b.id,cmd.id,state)).toEqual(first);
 await expect(acknowledgePictureVideo(svc,{userId:other.user!.id},s.id,a.id,b.id,cmd.id,state)).rejects.toThrow();
 await expect(acknowledgePictureVideo(svc,p,s.id,a.id,c.id,cmd.id,state)).rejects.toThrow(/attached/);
 const browserId=randomUUID(),pairingId=randomUUID(),expiresAt=Date.now()+60000;
 await svc.store.put('browser',{id:browserId,userId:p.userId,scopedSessionId:s.id,scopedDisplayId:a.id,pairingId,expiresAt});
 await svc.store.put('pairing',{id:pairingId,status:'approved',ownerId:p.userId,sessionId:s.id,displayId:a.id,browserSessionId:browserId,grantExpiresAt:expiresAt});
 const receiver={...p,browserId,pairingId,scopedSessionId:s.id,scopedDisplayId:a.id};
 await expect(svc.display(receiver,s.id,b.id)).rejects.toThrow();
 const paired=await issue();expect((await pictureContent(svc,receiver,s.id,a.id))?.source.videoCommand?.id).toBe(paired.id);
 expect((await acknowledgePictureVideo(svc,receiver,s.id,a.id,b.id,paired.id,state)).status).toBe('applied');
 await svc.store.put('browser',{id:browserId,userId:p.userId,scopedSessionId:s.id,scopedDisplayId:a.id,pairingId,expiresAt,captureOnly:true});
 await expect(acknowledgePictureVideo(svc,{...receiver},s.id,a.id,b.id,paired.id,state)).rejects.toThrow();
 const expiring=await issue();await svc.store.put('video-command',{...expiring,expiresAt:new Date(Date.now()-1).toISOString()});
 expect((await pictureContent(svc,p,s.id,a.id))?.source.videoCommand).toBeUndefined();
 expect((await acknowledgePictureVideo(svc,p,s.id,a.id,b.id,expiring.id,state)).status).toBe('expired');
 const stale=await issue();await o.submit(s.id,[b.id],fact('Replacement'));
 expect((await acknowledgePictureVideo(svc,p,s.id,a.id,b.id,stale.id,state)).status).toBe('superseded');
 await set(a.id,null);await expect(acknowledgePictureVideo(svc,p,s.id,a.id,b.id,stale.id,state)).rejects.toThrow(/attached/);
 await o.submit(s.id,[b.id],{version:1,template:'video',data:{url:'https://example.com/video.mp4'}});await set(a.id,b.id);
 await svc.updateDisplay(p,s.id,a.id,{held:true});expect((await pictureContent(svc,p,s.id,a.id))?.source.videoCommand).toBeUndefined();
 await expect(acknowledgePictureVideo(svc,p,s.id,a.id,b.id,stale.id,state)).rejects.toThrow(/hold/);
 await svc.updateDisplay(p,s.id,b.id,{held:true});await expect(issue()).rejects.toThrow(/hold/);
});
