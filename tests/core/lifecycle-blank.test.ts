import {afterEach,describe,it,expect,vi} from 'vitest';
import type {Response} from 'express';
import {startHarness,fact,success,type Harness} from './harness.js';
import {operationTable} from '../../src/server/mcp/operations.js';
import {resolveToolCall} from '../../src/server/mcp/catalog.js';
import {safeError} from '../../src/server/mcp/results.js';
import {AppError} from '../../src/server/store.js';
let h:Harness;
afterEach(async()=>{vi.restoreAllMocks();await h?.close();});
async function receiver(userId:string){const b=await h.runtime.auth.issueBrowser(userId,{cookie:()=>{}} as unknown as Response);return {userId,browserId:b.id};}
describe('retired end, reversible archive and true blank',()=>{
 it('retires end at discovery, direct and HTTP boundaries without changing content',async()=>{
  expect(operationTable().has('kanvas.session.end')).toBe(false);
  expect(JSON.stringify(resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.session.end',arguments:{sessionId:'old'}}))).toContain('retired');
  h=await startHarness();const a=await h.account(),s=await a.session(),p={userId:a.user!.id};
  await expect(h.runtime.service.execute('kanvas.session.end',{sessionId:s.id},p)).rejects.toMatchObject({code:'SESSION_END_RETIRED',status:410});
  const r=await a.request('POST','/api/sessions/'+s.id+'/end',{});expect(r.status).toBe(410);expect(r.error).toMatchObject({code:'SESSION_END_RETIRED'});expect(r.error?.message).toContain('archive');expect(r.error?.message).toContain('kanvas_delete');
  expect(await h.runtime.store.get('session',s.id)).not.toHaveProperty('endedAt');
 });
 it.each(['black','white','empty','ready'] as const)('retains and restores history for %s with retry and target boundaries',async mode=>{
  h=await startHarness();const a=await h.account(),b=await h.account(),s=await a.session(),d=await a.display(s.id),other=await a.display(s.id),p={userId:a.user!.id},svc=h.runtime.service;
  await a.submit(s.id,[d.id],fact('Retain this content'));
  const before=await svc.display(p,s.id,d.id),u=await svc.clear(p,s.id,[d.id],'blank-request',mode);
  expect(await svc.clear(p,s.id,[d.id],'blank-request',mode)).toMatchObject({id:u.id});
  await expect(svc.clear(p,s.id,[d.id],'blank-request',mode==='black'?'white':'black')).rejects.toMatchObject({code:'REQUEST_ID_CONFLICT'});
  expect(await svc.display(p,s.id,d.id)).toMatchObject({view:null,blankMode:mode});
  const history=await svc.history.list(await svc.display(p,s.id,d.id));expect(history.entries.some(e=>e.template==='fact')).toBe(true);expect(history.entries.at(-1)).toMatchObject({template:null,blankMode:mode});
  await svc.navigate(p,{sessionId:s.id,displayIds:[d.id],expectedRevisions:{[d.id]:u.revisions[d.id]},revision:before.revision,requestId:'back'});
  expect((await svc.display(p,s.id,d.id)).view?.data.text).toBe('Retain this content');
  await svc.navigate(p,{sessionId:s.id,displayIds:[d.id],expectedRevisions:{[d.id]:(await svc.display(p,s.id,d.id)).revision},revision:u.revisions[d.id],requestId:'forward'});
  expect(await svc.display(p,s.id,d.id)).toMatchObject({view:null,blankMode:mode});
  expect(await svc.display(p,s.id,other.id)).toMatchObject({revision:other.revision});
  await expect(svc.clear({userId:b.user!.id},s.id,[d.id],'foreign',mode)).rejects.toBeDefined();
 });
 it('migrates legacy ended sessions idempotently without deleting history, reports or privacy state',async()=>{
  h=await startHarness();const a=await h.account(),s=await a.session(),d=await a.display(s.id),p={userId:a.user!.id},svc=h.runtime.service;
  await a.submit(s.id,[d.id],fact('Historical view'));const history=await h.runtime.store.list('display-history',s.id,true);
  const report=success(await a.request<any>('POST','/api/sessions/'+s.id+'/feedback',{requestId:'historical-feedback',title:'Retained report',description:'Retained report history'}));
  const endedAt='2026-12-01T00:00:00.000Z';await h.runtime.store.put('session',{...s,endedAt});
  await h.runtime.store.put('device-privacy',{id:'privacy-fixture',ownerId:p.userId,locked:true,changedAt:endedAt});
  expect(await svc.archive.migrateEnded()).toEqual({migrated:1});expect(await svc.archive.migrateEnded()).toEqual({migrated:0});
  expect(await h.runtime.store.get('session',s.id,true)).toMatchObject({archivedAt:endedAt,legacyEndedAt:endedAt});expect(await h.runtime.store.get('session',s.id,true)).not.toHaveProperty('endedAt');
  expect(await h.runtime.store.list('display-history',s.id,true)).toEqual(history);expect(await h.runtime.store.get('report',report.id,true)).toEqual(report);expect(await h.runtime.store.get('device-privacy','privacy-fixture')).toMatchObject({locked:true});
  const review={sessionId:s.id,allAccounts:false,status:'all' as const,kind:'all' as const,limit:10};expect((await svc.reports.read(p,review)).reports.map(r=>r.id)).toContain(report.id);
  expect((await svc.accounts.activity(p,{sessionId:s.id,limit:100})).entries.some(e=>e.type==='session.ended-migrated-to-archive')).toBe(true);
  const foreign=await h.account();await expect(svc.accounts.activity({userId:foreign.user!.id},{sessionId:s.id})).rejects.toBeDefined();await expect(svc.reports.read({userId:foreign.user!.id},review)).rejects.toBeDefined();await expect(svc.reports.read({...p,scopedSessionId:s.id},review)).rejects.toBeDefined();
  await svc.archive.restore(p,{resource:'session',sessionId:s.id});expect((await a.detail(s.id)).displays[0].view?.data.text).toBe('Historical view');
 });
 it('keeps archived content recoverable and does not stop monitoring on refused deletion',async()=>{
  h=await startHarness();const a=await h.account(),s=await a.session(),p={userId:a.user!.id},svc=h.runtime.service,cancel=vi.spyOn(svc.monitoring,'cancelSession');
  await expect(svc.archive.delete(p,{resource:'session',sessionId:s.id})).rejects.toMatchObject({code:'ARCHIVE_FIRST'});expect(cancel).not.toHaveBeenCalled();
  await svc.archive.create(p,{resource:'session',sessionId:s.id});expect(cancel).toHaveBeenCalledWith(s.id);expect(success(await a.request<any>('GET','/api/start')).sessions).toEqual([]);
 });
 it('preserves the actionable offline error through safe MCP output',()=>{expect(safeError(new AppError('WINDOW_OFFLINE','private payload',409))).toMatchObject({code:'WINDOW_OFFLINE'});expect(JSON.stringify(safeError(new AppError('WINDOW_OFFLINE','private payload',409)))).not.toContain('private payload');});
});
describe('home receiver remains independent of content updates',()=>{
 it('pushes owner preferences, stays on home during checklist updates and accepts a fresh presentation after archive',async()=>{
  h=await startHarness();const a=await h.account(),b=await h.account(),p=await receiver(a.user!.id),q=await receiver(b.user!.id),svc=h.runtime.service;
  const d=await svc.devices.register(p,{installationId:'lifecycle-device'},'Mozilla/5.0'),w=await svc.devices.windows.register(p,d.id,'tab');
  const fd=await svc.devices.register(q,{installationId:'foreign-device'},'Mozilla/5.0'),fw=await svc.devices.windows.register(q,fd.id,'tab');
  const messages:any[]=[],foreign:any[]=[];const stream=await svc.devices.windows.stream(p,d.id,w.id,x=>messages.push(x)),other=await svc.devices.windows.stream(q,fd.id,fw.id,x=>foreign.push(x));
  try{
   await stream.push();await other.push();const first=messages.at(-1).preferencesRevision,foreignCount=foreign.length;
   await svc.experience.preferences(p,{overview:{layout:'list',showMetadata:true}});
   await vi.waitFor(()=>expect(messages.at(-1).preferencesRevision).toBeGreaterThan(first));expect(foreign.length).toBe(foreignCount);
   const s=await a.session(),display=await a.display(s.id);await a.submit(s.id,[display.id],{version:1,template:'checklist',data:{items:[{id:'one',title:'One',checked:false}]}});
   const checklistId=String((await svc.display(p,s.id,display.id)).view!.data.checklistId);
   await svc.devices.windows.report(p,d.id,w.id,{destination:'overview'});
   await svc.checklists.update(p,{sessionId:s.id,checklistId,requestId:'update-checklist',items:[{item:'one',checked:true}]});
   expect(await h.runtime.store.get('registered-window',w.id)).toMatchObject({atOverview:true});expect(await h.runtime.store.get('registered-window',w.id)).not.toHaveProperty('command');
   await svc.devices.windows.present(p,{deviceId:d.id,windowId:w.id,sessionId:s.id,displayId:display.id,requestId:'pending-old'});
   await svc.archive.create(p,{resource:'session',sessionId:s.id});await stream.push();expect(messages.at(-1)).toMatchObject({connected:true});expect(messages.at(-1).command).toBeUndefined();
   const fresh=await a.session(),next=await a.display(fresh.id);
   const present=await svc.devices.windows.present(p,{deviceId:d.id,windowId:w.id,sessionId:fresh.id,displayId:next.id,requestId:'fresh-present'});
   expect(present.window.command?.status).toBe('pending');
   await svc.devices.windows.report(p,d.id,w.id,{sessionId:fresh.id,displayId:next.id,renderedRevision:next.revision,commandId:present.commandId});
   expect(await h.runtime.store.get('registered-window',w.id)).toMatchObject({atOverview:false,sessionId:fresh.id,command:{status:'applied'}});
  }finally{stream.close();other.close();}
  const offlineSession=await a.session(),offlineDisplay=await a.display(offlineSession.id);
  await expect(svc.devices.windows.present(p,{deviceId:d.id,windowId:w.id,sessionId:offlineSession.id,displayId:offlineDisplay.id,requestId:'offline-window'})).rejects.toMatchObject({code:'WINDOW_OFFLINE'});
  const device:any=await h.runtime.store.get('registered-device',d.id);await expect(svc.devices.present(p,{deviceId:d.id,expectedVersion:device.version,sessionId:offlineSession.id,displayId:offlineDisplay.id,requestId:'offline-device'})).rejects.toMatchObject({code:'WINDOW_OFFLINE'});
 });
 it('matches sessions.list retained view counts to home without foreign sessions',async()=>{
  h=await startHarness();const a=await h.account(),b=await h.account(),s=await a.session(),d=await a.display(s.id),p={userId:a.user!.id};await b.session('Hidden foreign session');
  await a.submit(s.id,[d.id],fact('One'));await a.submit(s.id,[d.id],fact('Two'));await h.runtime.service.clear(p,s.id,[d.id],'blank','black');
  const listed:any=await h.runtime.service.execute('kanvas.sessions.list',{},p),root=success(await a.request<any>('GET','/api/start'));
  const sessions=Array.isArray(listed)?listed:listed.sessions;expect(sessions).toHaveLength(1);expect(sessions[0]).toMatchObject({id:s.id,displayCount:1,viewCount:2});expect(root.sessions[0].viewCount).toBe(2);
 });
});
