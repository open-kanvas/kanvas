import { Client } from '@modelcontextprotocol/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { operationRequest } from '../mcp/requests.js';
import { gameExample } from '../../src/shared/game';
import { GAME_PRESETS } from '../../src/shared/game';
import { validateView } from '../../src/shared/view-schemas';
import { createDisplay } from './support';
import { createSession } from './support';
import { expect } from './support';
import { openViewer } from './support';
import { publishPrepared } from './support';
import { register } from './support';
import { sessionApi } from './support';
import { sessionDetail } from './support';
import { test } from './support';
import { waitForDisplay } from './support';
import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { samples } from '../../src/shared/template-examples';
import { emailRuntime } from './email-oauth-fixture';
import { beginEmailConnector } from './email-oauth-fixture';
import { login } from './support';
import { viewerPath } from './support';
import { Store } from '../../src/server/store';
import { testDatabase } from '../postgres';
import type { ViewSpec } from '../../src/shared/types';

test.describe("checklist coverage 1", () => {



test('named progress updates never override the explicit highlight or deliberate scrolling',async({page})=>{
 await register(page);const s=await createSession(page,'Progress following'),d=await createDisplay(page,s,'Checklist screen'),viewer=await openViewer(page,s,d.id);
 const items=Array.from({length:90},(_,i)=>({id:'step'+i,title:'Task '+(i+1),detail:'Original instructions',checked:false}));await publishPrepared(page,s,[d.id],validateView({template:'checklist',data:{items,highlight:'step60'}}));await waitForDisplay(page,s,d.id,v=>v.appliedRevision===v.revision);
 const list=viewer.locator('.viewer-candidate .checklist-scroll');await expect.poll(()=>list.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);const key=String((await sessionDetail(page,s)).displays.find(v=>v.id===d.id)!.view!.data.checklistId);
 await list.hover();await viewer.mouse.wheel(0,-10000);await expect.poll(()=>list.evaluate(e=>e.scrollTop)).toBeLessThan(2);
 const update=(body:Record<string,unknown>)=>sessionApi(page,'/api/sessions/'+s+'/checklists/'+key,'PATCH',{requestId:randomUUID(),...body});
 expect((await update({check:['step60']})).status).toBe(200);await expect(list.locator('[data-task-id="step60"]')).toHaveClass(/is-done/);await viewer.waitForTimeout(500);expect(await list.evaluate(e=>e.scrollTop)).toBeLessThan(2);await expect(list.locator('[data-task-id="step60"]')).toHaveAttribute('aria-current','true');
 expect((await update({highlight:'step80'})).status).toBe(200);await expect.poll(()=>list.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
});

});

test.describe("checklist coverage 2", () => {

const quiet=async(page:Page)=>{for(const button of await page.locator('.viewer-toast button').all())await button.click();};
const fact=(text:string)=>({version:1 as const,template:'fact' as const,data:{text}});

test('rich stacked toasts and save-only checklist refresh reach multiple windows without replacing content',async({page,baseURL},info)=>{
 await register(page);const s=await createSession(page,'Checklist and notices'),d=await createDisplay(page,s,'Checklist'),viewer=await openViewer(page,s,d.id),second=await openViewer(page,s,d.id);
 await publishPrepared(page,s,[d.id],validateView({template:'checklist',data:{items:[{id:'one',title:'One',checked:false},{id:'two',title:'Two',checked:false}]}}));await waitForDisplay(page,s,d.id,x=>x.appliedRevision===x.revision);
 const current=(await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!,checklistId=String(current.view!.data.checklistId);
 const update=await sessionApi(page,`/api/sessions/${s}/checklists/${checklistId}`,'PATCH',{requestId:randomUUID(),items:[{item:'one',checked:true},{item:'two',checked:false}]});expect(update.status).toBe(200);
 for(const window of [viewer,second])await expect(window.locator('.viewer-candidate .checklist-scroll tr.is-done')).toHaveCount(1);
 const token=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Toast fixture',scopes:['read','publish']});const {Client,StreamableHTTPClientTransport}=await import('@modelcontextprotocol/client');const client=new Client({name:'notice-fixture',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+token.data!.token}}}));
 try{
  await viewer.route('https://example.com/notice.png',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Ot8AAAAASUVORK5CYII=','base64')}));await second.route('https://example.com/notice.png',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Ot8AAAAASUVORK5CYII=','base64')}));
  for(const window of [viewer,second])await window.route('https://example.com/broken.png',r=>r.fulfill({contentType:'image/png',body:'Not an image'}));
  const revision=(await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!.revision;
  for(let i=0;i<3;i++){const r=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.toast',arguments:{sessionId:s,displayIds:[d.id],title:'Notice '+i,description:'Supplied notification',icon:i===2?'https://example.com/broken.png':'https://example.com/notice.png',time:'2026-11-06T14:38:00Z',durationMs:60000}}});expect(r.isError).not.toBe(true);}
  await expect(viewer.locator('.viewer-toast-title')).toHaveCount(3);await expect(viewer.locator('.viewer-toast-icon[hidden]')).toHaveCount(1);await expect(viewer.locator('.viewer-toast time').first()).toHaveText(/^\d{2}:\d{2}$/);expect((await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!.revision).toBe(revision);await viewer.screenshot({path:info.outputPath('rich-toasts.png')});
  await publishPrepared(page,s,[d.id],fact('Keep this content'));await sessionApi(page,`/api/sessions/${s}/checklists/${checklistId}`,'PATCH',{requestId:randomUUID(),items:[{item:'one',title:'One',checked:false}]});await expect(viewer.locator('.viewer-candidate')).toContainText('Keep this content');
 }finally{await client.close();}
});
});

test.describe("checklist coverage 3", () => {


const view=(template:string,data:Record<string,unknown>,extra:Record<string,unknown>={})=>validateView({template,data,...extra} as never) as ViewSpec;
/** Publish and wait until this window has painted that revision: a measurement taken while the previous
 * view is being replaced reads an element that is already detached (empty computed style, no box). */
const shown=async(page:Page,viewer:Page,s:string,displayId:string,spec:ViewSpec)=>{await publishPrepared(page,s,[displayId],spec);const current=await waitForDisplay(page,s,displayId,x=>x.revision>0&&x.appliedRevision===x.revision);await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision',String(current.revision));return current;};
const setup=async(page:Page,name:string)=>{await register(page);const s=await createSession(page,name),d=await createDisplay(page,s,'Display'),viewer=await openViewer(page,s,d.id);return {s,d,viewer};};
const mcp=async(page:Page,baseURL:string)=>{const token=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Nov10 fixture',scopes:['read','publish']});const {Client,StreamableHTTPClientTransport}=await import('@modelcontextprotocol/client');const client=new Client({name:'nov10-fixture',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+token.data!.token}}}));return client;};
const use=async(client:Awaited<ReturnType<typeof mcp>>,operationId:string,args:Record<string,unknown>)=>{const result=await client.callTool({name:'kanvas_operate',arguments:{operationId,arguments:args}});return {isError:result.isError===true,structured:result.structuredContent as Record<string,any>};};
const inside=(inner:{x:number;y:number;width:number;height:number},outer:{x:number;y:number;width:number;height:number},slack=1.5)=>inner.x>=outer.x-slack&&inner.y>=outer.y-slack&&inner.x+inner.width<=outer.x+outer.width+slack&&inner.y+inner.height<=outer.y+outer.height+slack;


test('named updates preserve position while changed highlights move and mark one row',async({page},info)=>{
 const {s,d,viewer}=await setup(page,'Checklist by id');const items=Array.from({length:60},(_,i)=>({id:'t'+(i+1),title:'Acceptance item '+(i+1),checked:false,detail:'Original detail'}));await shown(page,viewer,s,d.id,view('checklist',{items}));
 const key=String((await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!.view!.data.checklistId),list=viewer.locator('.viewer-candidate .checklist-scroll');await expect(list.locator('tbody tr')).toHaveCount(60);
 const patch=(body:Record<string,unknown>)=>sessionApi<Record<string,any>>(page,'/api/sessions/'+s+'/checklists/'+key,'PATCH',{requestId:randomUUID(),...body});
 await list.hover();await viewer.mouse.wheel(0,800);await expect.poll(()=>list.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);const top=await list.evaluate(e=>e.scrollTop);
 const changed=await patch({items:[{item:'t58',checked:true}]});expect(changed.status).toBe(200);expect(changed.data!.changes.changed).toEqual([58]);await expect(list.locator('[data-task-id="t58"]')).toHaveClass(/is-done/);await viewer.waitForTimeout(500);expect(Math.abs(await list.evaluate(e=>e.scrollTop)-top)).toBeLessThan(2);
 expect((await patch({highlight:'t2'})).data!.highlight.id).toBe('t2');await expect(list.locator('tr[aria-current=true]')).toHaveCount(1);await expect(list.locator('tr[aria-current=true]')).toHaveAttribute('data-task-id','t2');await expect(list.locator('tr[aria-current=true]')).toBeInViewport();expect((await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!.view!.data.items).toHaveLength(60);await viewer.screenshot({path:info.outputPath('checklist-highlight.png')});
});

});

test.describe("checklist coverage 4", () => {

const evidence=()=>test.info().outputPath("screenshots");
test('compact checklist content columns, clean document, custom menu background and actual image zoom',async({page})=>{
 await register(page);const s=await createSession(page,'Feedback layouts'),d=await createDisplay(page,s,'Layouts');await publishPrepared(page,s,[d.id],{version:1,template:'checklist',data:{items:Array.from({length:17},(_,i)=>({id:'i'+i,title:`Prepare item ${i+1}`,detail:'Check the supplied details before continuing.'}))}});await page.goto(`/view/${s}/${d.id}`);await expect(page.locator('.viewer-candidate .checklist tbody tr')).toHaveCount(17);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`${evidence()}/${test.info().project.name}-checklist.png`});
 await publishPrepared(page,s,[d.id],{version:1,template:'document',data:{layout:'reading',quote:false,text:'Only the supplied document belongs here. '.repeat(20)}});await expect(page.locator('.viewer-candidate .document-content')).toBeVisible();await expect(page.getByText('Interpretation',{exact:true})).toHaveCount(0);await expect(page.locator('.viewer-candidate .reading-controls')).toHaveCount(0);
 await publishPrepared(page,s,[d.id],{version:1,template:'menu-board',data:{backgroundColor:'#123456',sections:[{name:'Coffee',items:[{name:'Espresso',price:3}]}]}});await expect(page.locator('.viewer-candidate .menu-board')).toHaveCSS('background-color','rgb(18, 52, 86)');
 // A real session-owned image, with no external dependency.
 const asset=await sessionApi<any>(page,`/api/sessions/${s}/assets`,'POST',{name:'zoom.svg',mimeType:'image/svg+xml',base64:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#4488cc"/><circle cx="300" cy="200" r="100" fill="#fff"/></svg>').toString('base64')});expect(asset.status).toBe(201);
 await publishPrepared(page,s,[d.id],{version:1,template:'image',data:{images:[{url:`/api/assets/${asset.data.id}`,alt:'Kanvas mark'}]}});await expect(page.locator('.viewer-candidate .image-frame img')).toBeVisible();const before=await page.locator('.viewer-candidate .image-frame img').boundingBox();const store=new Store(testDatabase(process.env.KANVAS_E2E_RUN_ID!));let tab:string;try{await store.ready;tab=(await store.list<any>('viewer',s)).find(v=>v.displayId===d.id)!.tabId;}finally{await store.close();}
 const revision=(await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!.revision;for(const scale of [1.6,.5]){expect((await sessionApi(page,`/api/sessions/${s}/displays/${d.id}/navigation`,'POST',{tabId:tab,requestId:crypto.randomUUID(),expectedRevision:revision,navigation:{action:'zoom',scale}})).status).toBe(200);await expect.poll(async()=> (await page.locator('.viewer-candidate .image-frame img').boundingBox())!.width/before!.width).toBeCloseTo(scale,1);}
 await page.screenshot({path:`${evidence()}/${test.info().project.name}-image-zoom.png`});
});
test('same-window zoom persists across checklist updates and different content; song defaults adapt to phone widths',async({page})=>{
 await register(page);const s=await createSession(page,'Persistent view zoom'),d=await createDisplay(page,s,'Main');const items=Array.from({length:17},(_,i)=>({id:'item'+i,title:'Item '+(i+1),detail:'Supplied checklist detail'}));await publishPrepared(page,s,[d.id],{version:1,template:'checklist',data:{items}});await page.goto(`/view/${s}/${d.id}`);await expect(page.locator('.viewer-candidate .checklist')).toBeVisible();let current=(await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!;const checklistId=current.view!.data.checklistId;
 const store=new Store(testDatabase(process.env.KANVAS_E2E_RUN_ID!));let tab:string;try{await store.ready;await expect.poll(async()=> (await store.list<any>('viewer',s)).filter(v=>v.displayId===d.id).length).toBeGreaterThan(0);tab=(await store.list<any>('viewer',s)).find(v=>v.displayId===d.id)!.tabId;}finally{await store.close();}
 expect((await sessionApi(page,`/api/sessions/${s}/displays/${d.id}/navigation`,'POST',{tabId:tab,requestId:crypto.randomUUID(),expectedRevision:current.revision,navigation:{action:'zoom',scale:.6}})).status).toBe(200);await expect(page.locator('.viewer-candidate .render-surface')).toHaveCSS('zoom','0.6');
 expect((await sessionApi(page,`/api/sessions/${s}/checklists/${checklistId}`,'PATCH',{requestId:crypto.randomUUID(),items:items.map((x,i)=>({item:x.id,checked:i===0}))})).status).toBe(200);expect((await sessionApi(page,`/api/sessions/${s}/checklists/${checklistId}/show`,'POST',{requestId:crypto.randomUUID(),displayId:d.id})).status).toBe(200);await expect(page.locator('.viewer-candidate .render-surface')).toHaveCSS('zoom','0.6');
 await publishPrepared(page,s,[d.id],{version:1,template:'fact',data:{text:'An independent view'}});await expect(page.locator('.viewer-candidate')).toContainText('An independent view');await expect(page.locator('.viewer-candidate .render-surface')).toHaveCSS('zoom','0.6');await sessionApi(page,`/api/sessions/${s}/checklists/${checklistId}/show`,'POST',{requestId:crypto.randomUUID(),displayId:d.id});await expect(page.locator('.viewer-candidate .checklist')).toBeVisible();await expect(page.locator('.viewer-candidate .render-surface')).toHaveCSS('zoom','0.6');
 // The following independent responsive-font assertion is at100% window zoom;
 // content replacement no longer resets this window's0.6 scale implicitly.
 const fontRevision=(await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!.revision;
 expect((await sessionApi(page,`/api/sessions/${s}/displays/${d.id}/navigation`,'POST',{tabId:tab,requestId:crypto.randomUUID(),expectedRevision:fontRevision,navigation:{action:'zoom',scale:1}})).status).toBe(200);await expect(page.locator('.viewer-candidate .render-surface')).toHaveCSS('zoom','1');
 await publishPrepared(page,s,[d.id],{version:1,template:'sing-along',data:{fontSize:40,pages:[{lines:[{lyrics:'Amazing grace, how sweet the sound',chords:[{at:0,chord:'C'},{at:15,chord:'G'}]}]}]}});await expect(page.locator('.viewer-candidate .song-lines')).toBeVisible();await expect(page.locator('.viewer-candidate .song-lines')).toHaveCSS('font-size',page.viewportSize()!.width<600?'30px':'40px');await page.screenshot({path:`${evidence()}/${test.info().project.name}-song.png`});
});
});

test.describe("checklist coverage 5", () => {

test('checked items persist after other content, then recall on another display with account details recipe',async({page},info)=>{
 await register(page);const created:any=await sessionApi(page,'/api/sessions','POST',{name:'Checklist memory'}),sessionId=created.data.id,display=created.data.displays[0],viewer=await openViewer(page,sessionId,display.id);
 await publishPrepared(page,sessionId,[display.id],{version:1,template:'checklist',title:'Release work',showTitle:true,data:{items:[{id:'a',title:'Review the release',checked:false},{id:'b',title:'Run tests',checked:false}]}});
 await expect(viewer.locator('[data-task-id="a"]')).toBeVisible();const initial=(await sessionDetail(page,sessionId)).displays.find(v=>v.id===display.id)!;expect((await sessionApi(page,'/api/sessions/'+sessionId+'/checklists/'+initial.view!.data.checklistId,'PATCH',{requestId:randomUUID(),check:['a']})).status).toBe(200);await expect(viewer.locator('.viewer-candidate [data-task-id="a"]')).toHaveClass(/is-done/);
 const checked=await waitForDisplay(page,sessionId,display.id,d=>(d.view?.data.items as any[])?.[0]?.checked===true),key=checked.view!.data.checklistId;
 await publishPrepared(page,sessionId,[display.id],{version:1,template:'fact',data:{text:'A different topic'}});await expect(viewer.getByText('A different topic',{exact:true})).toBeVisible();
 const second:any=await sessionApi(page,`/api/sessions/${sessionId}/displays`,'POST',{name:'Second',width:1000,height:700}),saved:any=await sessionApi(page,`/api/sessions/${sessionId}/checklists/${key}`);expect(saved.data.items[0].checked).toBe(true);
 const shown=await sessionApi(page,`/api/sessions/${sessionId}/checklists/${key}/show`,'POST',{displayId:second.data.id,expectedRevision:0,requestId:randomUUID()});expect(shown.status).toBe(200);
 const secondViewer=await openViewer(page,sessionId,second.data.id);await expect(secondViewer.locator('.viewer-candidate [data-task-id="a"]')).toHaveClass(/is-done/);await secondViewer.reload();await expect(secondViewer.locator('.viewer-candidate [data-task-id="a"]')).toHaveClass(/is-done/);
 await secondViewer.screenshot({path:info.outputPath('persistent-checklist.png'),animations:'disabled'});
 const account:any=await sessionApi(page,'/api/account/details');expect(account.data.tier).toBe('trial');await publishPrepared(page,sessionId,[second.data.id],account.data.publishRecipe.view);await expect(secondViewer.getByText('Your Kanvas account',{exact:true})).toBeVisible();await expect(secondViewer.getByText('Plan / quota tier',{exact:true})).toBeVisible();
 await secondViewer.screenshot({path:info.outputPath('account-details.png'),animations:'disabled'});
});
});
