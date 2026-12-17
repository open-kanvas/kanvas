import type {Page} from '@playwright/test';
import {Store} from '../../src/server/store';
import {testDatabase} from '../postgres';
import {test,expect,register,sessionApi,publishPrepared,sessionDetail,waitForDisplay} from './support';

async function setup(page:Page){
 await register(page);
 const userId=await page.evaluate(async()=> (await(await fetch('/api/auth/me')).json()).data.user.id);
 const fixtures=new Store(testDatabase(process.env.KANVAS_E2E_RUN_ID!));
 try{await fixtures.ready;await fixtures.put('account-tier',{id:userId,tier:'free'});}finally{await fixtures.close();}
 const made=await sessionApi<any>(page,'/api/sessions','POST',{name:'Density fixture',initialDisplay:false});expect(made.status).toBe(200);
 const s=made.data.id,config=await sessionDetail(page,s);
 expect((await sessionApi(page,'/api/sessions/'+s+'/config','PATCH',{expectedRevision:config.session.configRevision,config:{readingFontSize:22}})).status).toBe(200);
 return s;
}
const display=async(page:Page,s:string,name:string)=>{const r=await sessionApi<any>(page,'/api/sessions/'+s+'/displays','POST',{name,width:893,height:416});expect(r.status).toBeLessThan(300);return r.data;};
const shown=async(page:Page,s:string,d:string,view:any)=>{await publishPrepared(page,s,[d],view);await waitForDisplay(page,s,d,x=>x.appliedRevision===x.revision&&x.revision>0);await expect(page.locator('.viewer-shell')).toHaveAttribute('data-render-status','ready');};

test('root density preserves metadata, sharing, true empty state, keyboard links and lazy previews',async({page},info)=>{
 test.setTimeout(120000);const s=await setup(page),d=await display(page,s,'Main');
 await publishPrepared(page,s,[d.id],{version:1,template:'fact',title:'First content',data:{text:'A recognizable first view'}});
 for(let i=0;i<36;i++){const made=await sessionApi<any>(page,'/api/sessions','POST',{name:'Session '+i,initialDisplay:false});expect(made.status).toBe(200);await display(page,made.data.id,'Empty display');}
 await page.goto('/');await expect(page.locator('.overview-session')).toHaveCount(37);
 const metrics=await page.locator('.overview-session').evaluateAll(cards=>({visible:cards.filter(c=>{const r=c.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}).length,columns:getComputedStyle(cards[0].parentElement!).gridTemplateColumns.split(' ').length}));
 expect(metrics.visible).toBeGreaterThanOrEqual(info.project.name==='tv-css'?6:2);
 if(info.project.name==='tv-css')expect(metrics.columns).toBe(3);
 await info.attach('root-density-metrics',{body:JSON.stringify(metrics),contentType:'application/json'});
 await expect(page.getByText('No content yet',{exact:true}).first()).toBeVisible();await expect(page.getByText('Nothing shown',{exact:true})).toHaveCount(0);
 const card=page.locator('.overview-session').first(),badge=card.locator('.overview-sharing');await expect(badge).toHaveAttribute('data-sharing','private');
 expect(await badge.evaluate(el=>{const p=el.parentElement!.getBoundingClientRect(),r=el.getBoundingClientRect();return p.right-r.right<15&&p.bottom-r.bottom<15;})).toBe(true);
 // Metadata is opt-in; verify both the default absence and the enabled contract.
 await expect(card.locator('.overview-counts')).toHaveCount(0);await expect(card.locator('time')).toHaveCount(0);
 const preferences=(await sessionApi<any>(page,'/api/preferences')).data;
 expect((await sessionApi(page,'/api/preferences','PATCH',{expectedRevision:preferences.revision,overview:{showMetadata:true}})).status).toBe(200);
 await page.reload();await expect(page.locator('.overview-session')).toHaveCount(37);
 await expect(card.locator('.overview-counts')).toContainText('connected');await expect(card.locator('time')).toHaveAttribute('datetime',/.+/);
 const link=card.getByRole('link').first();await link.focus();await expect(link).toBeFocused();expect(await link.evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe('none');
 expect(await page.locator('.overview-miniature[data-mounted=true]').count()).toBeLessThan(37);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('root-density.png')});await link.press('Enter');await expect(page.locator('.viewer-shell')).toBeVisible();
});

test('focused color picker exposes all presets and custom input at default zoom with readable keyboard targets',async({page},info)=>{
 const s=await setup(page),d=await display(page,s,'Color');await page.goto('/view/'+s+'/'+d.id);
 await shown(page,s,d.id,{version:1,template:'settings',title:'Color',data:{dimension:'style'}});
 const form=page.locator('.viewer-candidate .surface-settings'),buttons=form.locator('.visual-color button');await expect(buttons).toHaveCount(17);await expect(form).toHaveAttribute('data-dimension','style');
 for(const button of await buttons.all())await expect(button).toBeInViewport({ratio:1});await expect(form.getByLabel('Custom color',{exact:true})).toBeInViewport({ratio:1});
 expect(await form.locator('.surface-settings-scroll').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
 expect(await buttons.evaluateAll(bs=>bs.every(b=>parseFloat(getComputedStyle(b).fontSize)>=16&&b.getBoundingClientRect().height>=44))).toBe(true);
 const lime=form.getByRole('button',{name:'Lime',exact:true});await lime.focus();await expect(lime).toBeFocused();await lime.press('Enter');await expect(lime).toHaveAttribute('aria-pressed','true');await expect.poll(async()=>(await sessionDetail(page,s)).session.config.style).toBe('lime');
 expect((await sessionDetail(page,s)).session.config.readingFontSize).toBe(22);
 await expect(form.locator('.surface-settings-status')).toHaveText('Settings saved.');
 for(const button of await buttons.all())await expect(button).toBeInViewport({ratio:1});
 await expect(form.getByLabel('Custom color',{exact:true})).toBeInViewport({ratio:1});
 expect(await form.locator('.surface-settings-scroll').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
 await page.locator('.viewer-toast button').evaluateAll(buttons=>buttons.forEach(button=>(button as HTMLButtonElement).click()));
 await page.screenshot({path:info.outputPath('color-fit.png')});
 await shown(page,s,d.id,{version:1,template:'settings',data:{dimension:'readingFontSize'}});await expect(page.getByRole('button',{name:'22 px (default)',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('gallery with four displays and thirteen views stays compact without hiding titles or optional metadata',async({page},info)=>{
 test.setTimeout(120000);const s=await setup(page),ds=[];
 for(let i=0;i<4;i++)ds.push(await display(page,s,'Display '+(i+1)));
 for(let i=0;i<13;i++)await publishPrepared(page,s,[ds[i%4].id],{version:1,template:'fact',title:'Retained '+(i+1),data:{text:'Visible content '+(i+1)}});
 await page.goto('/view/'+s+'/'+ds[0].id);await shown(page,s,ds[0].id,{version:1,template:'overview',data:{}});
 const groups=page.locator('.viewer-candidate .retained-overview-group');await expect(groups).toHaveCount(4);const cards=groups.locator('article');await expect(cards).toHaveCount(13);await expect(cards.locator('.overview-card-caption time')).toHaveCount(0);
 expect(await cards.first().evaluate(el=>el.getBoundingClientRect().width)).toBeLessThan(230);expect(await cards.locator('.retained-preview').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThanOrEqual(101);
 const action=cards.first().getByRole('button');await action.focus();await expect(action).toBeFocused();await page.locator('.viewer-toast button').evaluateAll(buttons=>buttons.forEach(button=>(button as HTMLButtonElement).click()));await page.screenshot({path:info.outputPath('gallery-density.png')});
 await shown(page,s,ds[0].id,{version:1,template:'overview',data:{showMetadata:true}});await expect(groups.locator('.overview-card-caption time')).toHaveCount(13);expect(await groups.locator('.overview-card-caption').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);expect((await sessionDetail(page,s)).session.config.readingFontSize).toBe(22);
});

test('explicit root and gallery zoom survives reload without overwriting reading preferences',async({page,baseURL})=>{
 const {Client,StreamableHTTPClientTransport}=await import('@modelcontextprotocol/client');
 const {operationId}=await import('../../src/server/mcp/operations');
 const {randomUUID}=await import('node:crypto');
 const s=await setup(page),d=await display(page,s,'Zoom');
 const issued=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable zoom check',scopes:['read','publish']});
 const client=new Client({name:'zoom-regression',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL!),{requestInit:{headers:{Authorization:'Bearer '+issued.data!.token}}}));
 const call=async(name:string,args:Record<string,unknown>)=>{const r=await client.callTool({name:'kanvas_operate',arguments:{operationId:operationId(name),arguments:args}});expect(r.isError).not.toBe(true);return (r.structuredContent as any).data;};
 try{
  await page.goto('/');await expect(page.locator('.account-overview')).toBeVisible();
  const inventory=()=>sessionApi<any>(page,'/api/devices');
  await expect.poll(async()=> (await inventory()).data.devices.some((d:any)=>d.windows.some((w:any)=>w.connected&&w.location==='overview'))).toBe(true);
  const device=(await inventory()).data.devices.find((d:any)=>d.windows.some((w:any)=>w.connected&&w.location==='overview')),window=device.windows.find((w:any)=>w.connected&&w.location==='overview');
  await call('kanvas.window.viewport',{deviceId:device.id,windowId:window.id,expectedVersion:window.version,requestId:randomUUID(),navigation:{action:'zoom',scale:.75}});
  await expect.poll(()=>page.locator('.account-overview').evaluate(el=>getComputedStyle(el).zoom)).toBe('0.75');
  await page.reload();await expect.poll(()=>page.locator('.account-overview').evaluate(el=>getComputedStyle(el).zoom)).toBe('0.75');
  await page.goto('/view/'+s+'/'+d.id);await shown(page,s,d.id,{version:1,template:'overview',data:{}});
  const current=(await sessionDetail(page,s)).displays.find(x=>x.id===d.id)!;
  await call('kanvas.navigation.control',{sessionId:s,displayId:d.id,expectedRevision:current.revision,requestId:randomUUID(),navigation:{action:'zoom',scale:1.25}});
  const surface=page.locator('.viewer-candidate .render-surface').first();
  await expect.poll(()=>surface.evaluate(el=>getComputedStyle(el).zoom)).toBe('1.25');
  await page.reload();await expect.poll(()=>surface.evaluate(el=>getComputedStyle(el).zoom)).toBe('1.25');
  expect((await sessionDetail(page,s)).session.config.readingFontSize).toBe(22);
 }finally{await client.close();}
});

test('viewer fills the resized CSS viewport and paints the page in the theme color',async({page})=>{
 const s=await setup(page),d=await display(page,s,'Tablet');await page.goto('/view/'+s+'/'+d.id);
 await shown(page,s,d.id,{version:1,template:'fact',title:'Tablet fit',data:{text:'Fills the window'}});
 const shell=page.locator('.viewer-shell'),size=page.viewportSize()!;
 // A browser page zoom-out gives the layout more CSS pixels. Without a keyboard the shell must not keep a pinned pixel height.
 await page.setViewportSize({width:Math.round(size.width*1.25),height:Math.round(size.height*1.25)});
 await expect.poll(()=>shell.evaluate(el=>({pinned:el.style.getPropertyValue('--viewer-height'),gap:Math.abs(innerHeight-el.getBoundingClientRect().height)}))).toEqual({pinned:'',gap:0});
 expect(await page.evaluate(()=>[getComputedStyle(document.documentElement).backgroundColor,getComputedStyle(document.body).backgroundColor])).toEqual(['rgb(21, 21, 21)','rgb(21, 21, 21)']);
 // Safari text autosizing would enlarge zoomed-out text again.
 const adjustment=await page.evaluate(()=>{
  const property=['text-size-adjust','-webkit-text-size-adjust'].find(name=>CSS.supports(name,'100%'));
  return {property,value:property?getComputedStyle(document.documentElement).getPropertyValue(property):null};
 });
 expect(adjustment.property,'The engine must support an actual text autosizing property').toBeTruthy();
 expect(adjustment.value).toBe('100%');
});

// Synthetic VisualViewport geometry exercises the event/height policy; this is
// not a physical keyboard, Safari browser chrome, or pinch-gesture acceptance test.
test('viewer releases keyboard height across close, zoom and orientation transitions',async({page})=>{
 const s=await setup(page),d=await display(page,s,'Viewport transitions');await page.goto('/view/'+s+'/'+d.id);
 await shown(page,s,d.id,{version:1,template:'fact',data:{text:'Viewport transitions'}});
 const shell=page.locator('.viewer-shell');
 const geometry=async(scale:number,occluded:number,event='resize')=>page.evaluate(({scale,occluded,event})=>{
  const vv=window.visualViewport!;
  Object.defineProperties(vv,{scale:{configurable:true,get:()=>scale},height:{configurable:true,get:()=>innerHeight-occluded}});
  if(event==='orientationchange')window.dispatchEvent(new Event(event));else vv.dispatchEvent(new Event(event));
 },{scale,occluded,event});
 const pinned=()=>shell.evaluate(el=>el.style.getPropertyValue('--viewer-height'));
 const full=async()=>{await expect.poll(pinned).toBe('');await expect.poll(()=>shell.evaluate(el=>Math.abs(innerHeight-el.getBoundingClientRect().height))).toBeLessThanOrEqual(1);};
 await full();
 await geometry(1,220);await expect.poll(pinned).toBe(String(await page.evaluate(()=>innerHeight-220))+'px');
 await geometry(1,0);await full();
 await geometry(1,220);await expect.poll(pinned).not.toBe('');
 // Once zoomed, visual-viewport shrinkage cannot identify keyboard occlusion.
 // Release an earlier keyboard pin rather than retaining a stale pixel height.
 await geometry(1.5,220);await full();
 await geometry(1,0);await full();
 const size=page.viewportSize()!;
 await page.setViewportSize({width:size.height,height:size.width});
 await geometry(1,0,'orientationchange');await full();
 await geometry(1,150,'orientationchange');await expect.poll(pinned).toBe(String(await page.evaluate(()=>innerHeight-150))+'px');
 await page.setViewportSize(size);await geometry(1,0,'orientationchange');await full();
});
