import {afterEach,it,expect} from 'vitest';
import {startHarness,success,type Harness} from './harness.js';
import type {AuthPrincipal} from '../../src/server/auth.js';
import type {ViewSpec} from '../../src/shared/types.js';
let h:Harness;
afterEach(async()=>await h?.close());
it('restores saved planner items and committed export; subsequent edits use restored data and current authority',async()=>{
 h=await startHarness();const owner=await h.account(),foreign=await h.account(),s=await owner.session(),d=await owner.display(s.id),svc=h.runtime.service,p={userId:owner.user!.id};
 const items=[{id:'one',title:'Original appointment',start:'2026-12-08T10:00:00Z',end:'2026-12-08T11:00:00Z'},{id:'two',title:'Retain me',start:'2026-12-08T12:00:00Z',end:'2026-12-08T13:00:00Z'}];
 await owner.submit(s.id,[d.id],{version:1,template:'planner',data:{view:'week',anchorDate:'2026-12-07',timeZone:'UTC',items}} as ViewSpec);
 const read=()=>svc.planners.read(p,{sessionId:s.id,displayId:d.id,includeIcs:true});
 const original=await read();await svc.planners.finalize(p,{sessionId:s.id,displayId:d.id,expectedRevision:original.revision,requestId:'finalize'});
 const committed=await read();
 const edited=await svc.planners.edit(p,{sessionId:s.id,displayId:d.id,expectedRevision:committed.revision,requestId:'edit',removeItemIds:['two'],upsertItems:[{...items[0],title:'Changed appointment'}]});
 expect((await read()).items).toEqual([{...items[0],title:'Changed appointment'}]);
 const nav={sessionId:s.id,displayIds:[d.id],expectedRevisions:{[d.id]:edited.update.revisions[d.id]},direction:'back' as const,requestId:'back'};
 const before=await h.runtime.store.get('display',d.id),frames=await svc.history.frames(await svc.display(p,s.id,d.id));
 const otherSession=await owner.session();
 for(const kind of ['foreign','read-only','selected-other','revoked']){
  let who:AuthPrincipal;
  if(kind==='foreign')who={userId:foreign.user!.id};else{const t=await svc.auth.issueToken(p.userId,kind,kind==='read-only'?['read']:['read','publish'],kind==='selected-other'?[otherSession.id]:undefined);who=await svc.auth.authorize({get:()=> 'Bearer '+t.value} as any);if(kind==='revoked')await svc.auth.revokeToken(p.userId,t.token.id);}
  await expect(svc.navigate(who,{...nav,requestId:kind})).rejects.toBeDefined();
  expect(await h.runtime.store.get('display',d.id)).toEqual(before);
 }
 await expect(svc.navigate(p,{...nav,expectedRevisions:{[d.id]:committed.revision},requestId:'stale'})).rejects.toMatchObject({code:'REVISION_CONFLICT'});
 const restored=await svc.navigate(p,nav);expect(await svc.navigate(p,nav)).toMatchObject({id:restored.id});
 const saved=await read();expect(saved.items).toEqual(committed.items);expect(saved.status).toBe('committed');
 if(!('ics' in saved && 'ics' in committed))throw new Error('Expected both committed ICS exports');
 expect(saved.ics).toEqual(expect.stringContaining('BEGIN:VCALENDAR'));expect(saved.ics).toBe(committed.ics);
 expect((await h.runtime.store.get<any>('display',d.id)).view.data.items).toEqual(committed.items);
 expect(await svc.history.frames(await svc.display(p,s.id,d.id))).toEqual(frames.map(f=>({...f,current:f.revision===committed.revision})));
 await svc.planners.edit(p,{sessionId:s.id,displayId:d.id,expectedRevision:saved.revision,requestId:'edit-restored',upsertItems:[{...items[0],title:'New edit after restore'}]});
 expect((await read()).items).toEqual([{...items[0],title:'New edit after restore'},items[1]]);
 // A new edit appends without discarding the old forward revision.
 expect((await svc.history.frames(await svc.display(p,s.id,d.id))).some(f=>{const items=f.view?.data.items;return Array.isArray(items)&&items[0]?.title==='Changed appointment';})).toBe(true);
 const member=await h.account();success(await owner.request('POST','/api/sessions/'+s.id+'/members',{username:member.user!.username,role:'editor'}));
 success(await owner.request('DELETE','/api/sessions/'+s.id+'/members/'+member.user!.id));
 await expect(svc.navigate({userId:member.user!.id},{...nav,requestId:'removed-member'})).rejects.toBeDefined();
});
it('appends every distinct live sample, retries exactly once and restores complete sample data',async()=>{
 h=await startHarness();const owner=await h.account(),s=await owner.session(),d=await owner.display(s.id),svc=h.runtime.service,p={userId:owner.user!.id};
 await owner.submit(s.id,[d.id],{version:1,template:'number',data:{value:10,label:'Original'}} as ViewSpec);
 let svcDisplay=await svc.display(p,s.id,d.id);const frames=()=>svc.history.frames(svcDisplay);
 const initial=(await frames()).length,revision=svcDisplay.revision;
 for(const [index,value] of [20,30,30].entries()){
  const args={sessionId:s.id,displayId:d.id,requestId:'sample-'+index,expectedRevision:revision+index,data:{value,label:'Sample '+index}};
  const update=await svc.livePush(p,args);expect(await svc.livePush(p,args)).toMatchObject({id:update.id});
  svcDisplay=await svc.display(p,s.id,d.id);const history=await frames();expect(history).toHaveLength(initial+index+1);expect(history.at(-1)?.view?.data).toEqual(args.data);
 }
 for(const value of [30,20,10]){const current=await svc.display(p,s.id,d.id);await svc.navigate(p,{sessionId:s.id,displayIds:[d.id],expectedRevisions:{[d.id]:current.revision},direction:'back',requestId:'back-'+value});expect((await svc.display(p,s.id,d.id)).view?.data.value).toBe(value);}
});
