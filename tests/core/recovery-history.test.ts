import type {AuthPrincipal} from '../../src/server/auth.js';
import {afterEach,describe,it,expect} from 'vitest';
import {startHarness,success,type Harness} from './harness.js';
let h:Harness;
afterEach(async()=>{await h?.close();});
describe('settings and guidance recovery history',()=>{
 it('retains defaults, edits and private drafts, pages them, and reapplies through guarded writes',async()=>{
  h=await startHarness();const o=await h.account(),p={userId:o.user!.id};
  const call=(n:string,a:unknown)=>h.runtime.service.execute(n,a,p) as Promise<any>;
  await call('kanvas.preferences.update',{config:{theme:'light'}});
  await call('kanvas.preferences.update',{config:{theme:'dark'}});
  const history=await call('kanvas.history.read',{kind:'preferences',limit:1});
  expect(history.entries[0].value.config.theme).toBe('light');expect(history.nextCursor).toBeTruthy();
  const page=await call('kanvas.history.read',{kind:'preferences',limit:1,beforeId:history.nextCursor});expect(page.entries[0].value.revision).toBe(0);
  await call('kanvas.preferences.update',{expectedRevision:2,config:history.entries[0].value.config});
  expect((await call('kanvas.preferences.read',{})).config.theme).toBe('light');
  await call('kanvas.guidance.set',{scope:'user',text:'First',requestId:'first'});
  await call('kanvas.guidance.set',{scope:'user',text:'Second',requestId:'second'});
  const g=await call('kanvas.history.read',{kind:'agent-guidance'});expect(g.entries.map((x:any)=>x.value.text)).toContain('First');expect(g.entries.some((x:any)=>x.value.revision===0)).toBe(true);
  const draft={scope:'user',text:'Private draft',requestId:'draft-first'};
  await call('kanvas.guidance.draft.edit',draft);await call('kanvas.guidance.draft.edit',draft);
  await call('kanvas.guidance.draft.edit',{scope:'user',text:'Changed draft',requestId:'draft-second'});
  const d=await call('kanvas.history.read',{kind:'agent-guidance-draft'});expect(d.entries).toHaveLength(2);expect(d.entries[0].value.text).toBe('Private draft');
  await expect(call('kanvas.preferences.update',{expectedRevision:0,config:{theme:'dark'}})).rejects.toMatchObject({code:'REVISION_CONFLICT'});
  expect((await call('kanvas.history.read',{kind:'preferences'})).entries).toHaveLength(3);
 });
 it('keeps session history owner-only, rejects foreign/scoped/revoked access and rolls history back with state',async()=>{
  h=await startHarness();const o=await h.account(),foreign=await h.account(),s=await o.session(),p={userId:o.user!.id};
  const call=(n:string,a:unknown,who:AuthPrincipal=p)=>h.runtime.service.execute(n,a,who) as Promise<any>;
  await call('kanvas.settings.update',{sessionId:s.id,config:{theme:'light'}});
  const args={kind:'session-config',targetId:s.id};
  expect((await call('kanvas.history.read',args)).entries[0].value.config.theme).toBe('dark');
  await expect(call('kanvas.history.read',args,{userId:foreign.user!.id})).rejects.toBeTruthy();
  const {token}=await h.runtime.auth.issueToken(p.userId,'limited',['read'],[s.id]);
  await expect(call('kanvas.history.read',{kind:'preferences'},{...p,tokenId:token.id})).rejects.toBeTruthy();
  const full=await h.runtime.auth.issueToken(p.userId,'full-history',['read']);
  await call('kanvas.history.read',args,{...p,tokenId:full.token.id});
  await h.runtime.service.store.put('token',{...full.token,revoked:true});
  await expect(call('kanvas.history.read',args,{...p,tokenId:full.token.id})).rejects.toBeTruthy();
  const before=await h.runtime.service.store.list('recovery-history');
  await expect(h.runtime.service.store.transaction(async()=>{await h.runtime.service.updateConfig(p,s.id,1,{theme:'dark'});throw new Error('abort');})).rejects.toThrow('abort');
  expect(await h.runtime.service.store.list('recovery-history')).toEqual(before);
  expect((await o.detail(s.id)).session.config.theme).toBe('light');
 });
 it('retains library replacements but does not expose another account library or deleted prompt history',async()=>{
  h=await startHarness();const o=await h.account(),other=await h.account(),p={userId:o.user!.id};
  const call=(n:string,a:unknown,who:AuthPrincipal=p)=>h.runtime.service.execute(n,a,who) as Promise<any>;
  await call('kanvas.guidance.library.save',{promptId:'p',name:'Prompt',text:'Original',requestId:'save1'});
  await call('kanvas.guidance.library.save',{promptId:'p',name:'Prompt',text:'Edited',requestId:'save2'});
  const args={kind:'guidance-library',targetId:'p'};
  expect((await call('kanvas.history.read',args)).entries[0].value.text).toBe('Original');
  await expect(call('kanvas.history.read',args,{userId:other.user!.id})).rejects.toBeTruthy();
  await call('kanvas.guidance.library.delete',{promptId:'p',requestId:'delete1'});
  await expect(call('kanvas.history.read',args)).rejects.toBeTruthy();
 });
});
it('captures group/context defaults, guidance activation and decision settings with current admin boundaries',async()=>{
 h=await startHarness();const o=await h.account(),p={userId:o.user!.id},outsider=await h.account();
 const call=(n:string,a:unknown,who:AuthPrincipal=p)=>h.runtime.service.execute(n,a,who) as Promise<any>;
 const group=await call('kanvas.group.create',{kind:'team',name:'History team',requestId:'group-create'});
 const groupId=group.id??group.group?.id;expect(groupId).toBeTruthy();
 await call('kanvas.group.update',{groupId,name:'Renamed team'});
 expect((await call('kanvas.history.read',{kind:'group',targetId:groupId})).entries[0].value.name).toBe('History team');
 await expect(call('kanvas.history.read',{kind:'group',targetId:groupId},{userId:outsider.user!.id})).rejects.toBeTruthy();
 const s=await o.session();
 await call('kanvas.session.context.set',{sessionId:s.id,teamId:groupId,overrides:{theme:'light'}});
 await call('kanvas.session.context.set',{sessionId:s.id,teamId:groupId,overrides:{theme:'dark'}});
 expect((await call('kanvas.history.read',{kind:'session-context',targetId:s.id})).entries[0].value.overrides.theme).toBe('light');
 await call('kanvas.guidance.set',{scope:'session',sessionId:s.id,text:'Original session guidance',requestId:'session-guide'});
 await call('kanvas.guidance.library.save',{promptId:'activate',name:'Next',text:'Replacement',requestId:'library-create'});
 await call('kanvas.guidance.library.activate',{promptId:'activate',sessionId:s.id,requestId:'activate'});
 expect((await call('kanvas.history.read',{kind:'agent-guidance',scope:'session',targetId:s.id})).entries[0].value.text).toBe('Original session guidance');
 // Exercise the real human browser route; history does not bypass write authority.
 const original=success(await o.request<any>('GET','/api/decision-settings'));
 success(await o.request('PUT','/api/decision-settings',{settings:{holdSeconds:91}}));
 expect((await call('kanvas.history.read',{kind:'decision-settings'})).entries[0].value.settings.holdSeconds).toBe(original.settings.holdSeconds);
 const agent=await h.runtime.auth.issueToken(p.userId,'no-human-authority');
 await expect(call('kanvas.decision.settings.update',{settings:{holdSeconds:92}},{...p,tokenId:agent.token.id})).rejects.toMatchObject({code:'HUMAN_AUTHORITY_REQUIRED'});
 expect((await call('kanvas.history.read',{kind:'decision-settings'},{userId:outsider.user!.id})).entries).toEqual([]);
});
it('does not capture credentials and orders rapid replacements without duplicate snapshots',async()=>{
 h=await startHarness();const o=await h.account(),p={userId:o.user!.id},store=h.runtime.service.store;
 await store.atomic(async()=>{
  await store.put('preferences',{id:p.userId,revision:1,config:{theme:'dark'}});
  for(let revision=2;revision<=5;revision++)await store.put('preferences',{id:p.userId,revision,config:{theme:'dark'}});
  await store.put('preferences',{id:p.userId,revision:5,config:{theme:'dark'}});
 });
 const r=await h.runtime.service.execute('kanvas.history.read',{kind:'preferences',limit:10},p) as any;
 expect(r.entries.map((x:any)=>x.value.revision)).toEqual([4,3,2,1]);
 const {token}=await h.runtime.auth.issueToken(p.userId,'not-history');await store.put('token',{...token,name:'changed'});
 expect((await store.list<any>('recovery-history')).every(x=>x.targetKind!=='token')).toBe(true);
});
it('keeps session drafts author-private and denies current non-admin group members',async()=>{
 h=await startHarness();const o=await h.account(),other=await h.account(),p={userId:o.user!.id},q={userId:other.user!.id};
 const call=(n:string,a:unknown,who:AuthPrincipal=p)=>h.runtime.service.execute(n,a,who) as Promise<any>;
 const group=await call('kanvas.group.create',{kind:'team',name:'Private',requestId:'private-team'}),groupId=group.id??group.group?.id;
 await call('kanvas.group.member.set',{groupId,username:other.user!.username,role:'admin'});
 for(const [who,label] of [[p,'owner'],[q,'admin']] as const){
  await call('kanvas.guidance.draft.edit',{scope:'team',groupId,text:label+' secret',requestId:label+'-first'},who);
  await call('kanvas.guidance.draft.edit',{scope:'team',groupId,text:label+' next',requestId:label+'-second'},who);
 }
 const args={kind:'agent-guidance-draft',scope:'team',targetId:groupId};
 expect((await call('kanvas.history.read',args)).entries[0].value.text).toBe('owner secret');
 expect((await call('kanvas.history.read',args,q)).entries[0].value.text).toBe('admin secret');
 await call('kanvas.group.member.set',{groupId,username:other.user!.username,role:'member'});
 await expect(call('kanvas.history.read',args,q)).rejects.toBeTruthy();
 const s=await o.session();
 await call('kanvas.member.add',{sessionId:s.id,username:other.user!.username,role:'editor'});
 await call('kanvas.settings.update',{sessionId:s.id,config:{theme:'light'}});
 await expect(call('kanvas.history.read',{kind:'session-config',targetId:s.id},q)).rejects.toBeTruthy();
});
