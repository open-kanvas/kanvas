import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {test,expect,register,createSession,createDisplay,openViewer,sessionApi,waitForDisplay,sessionDetail,publishPrepared} from './support';

test('0.49 production split fitting, real publish telemetry and missing viewport hints',async({page,baseURL},info)=>{
 test.setTimeout(150000);
 await register(page);const sessionId=await createSession(page,'ALL7 disposable fit',false),display=await createDisplay(page,sessionId,'Fit receiver'),displayId=display.id;
 const issued=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable ALL7 bundle fixture',scopes:['read','publish']});expect(issued.status).toBe(201);
 const client=new Client({name:'all7-bundle-fixture',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+issued.data!.token}}}));
 const call=async(operationId:string,args:Record<string,unknown>)=>{const r=await client.callTool({name:'kanvas_operate',arguments:{operationId,arguments:args}});expect(r.isError,JSON.stringify(r.structuredContent)).not.toBe(true);return (r.structuredContent as any).data;};
 const view=(rows:number,marker="")=>({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'table',showTitle:false,data:{columns:['Value','Meaning'],rows:Array.from({length:rows},(_,i)=>({Value:String(i),Meaning:'保留内容 '+i+' '+marker+' https://example.com/'})),pageSize:100}}}))}});
 const receipts:any[]=[];
 try{
  const missingRequest=randomUUID();await call('kanvas.publish',{sessionId,displayId,requestId:missingRequest,view:view(8)});
  // Offline acceptance can precede preparation. Observe this same request, never resubmit.
  await expect.poll(async()=>{const status=await call('kanvas.update.status',{sessionId,requestId:missingRequest});return status.delivery[displayId].paneFit?.[0]?.panes.length??0;}).toBe(4);
  const missing=await call('kanvas.update.status',{sessionId,requestId:missingRequest});
  expect(missing.delivery[displayId].paneFit[0]).toMatchObject({viewportSource:'device-type-fallback',device:'unknown'});receipts.push({missing:missing.delivery[displayId]});
  const viewer=await openViewer(page,sessionId,displayId);await waitForDisplay(page,sessionId,displayId,d=>d.online&&d.appliedRevision===d.revision);
  const frames=viewer.locator('.viewer-candidate iframe.split-pane');
  const geometry=()=>frames.evaluateAll(es=>es.map(e=>{const f=e as HTMLIFrameElement;return {width:f.clientWidth,height:f.clientHeight,scale:Number(f.dataset.fitScale),maxX:Number(f.dataset.fitOverflowX),maxY:Number(f.dataset.fitOverflowY),measured:f.dataset.fitMeasured,fitWidth:Number(f.dataset.fitWidth),fitHeight:Number(f.dataset.fitHeight)};}));
  for(const size of [{width:960,height:540},{width:390,height:844},{width:1920,height:1080}]){
   await viewer.setViewportSize(size);
   const requestId=randomUUID();await call('kanvas.publish',{sessionId,displayId,requestId,view:view(100,String(size.width))});
   await expect.poll(async()=>{const status=await call('kanvas.update.status',{sessionId,requestId});await writeFile(info.outputPath('049-update-diagnostic.json'),JSON.stringify(status,null,2));return Number.isInteger(status.revisions[displayId]);}).toBe(true);
   const revision=(await call('kanvas.update.status',{sessionId,requestId})).revisions[displayId];
   await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision',String(revision));
   expect((await sessionDetail(viewer,sessionId)).displays.find(d=>d.id===displayId)?.revision).toBe(revision);
   await expect.poll(async()=>{const g=await geometry();return g.length===4&&g.every(p=>p.measured==='true'&&p.fitWidth===p.width&&p.fitHeight===p.height&&p.scale>=.65&&p.scale<=1);}).toBe(true);
   const viewport=await viewer.locator('.viewer-candidate .browsing-root').evaluate(e=>({width:e.clientWidth,height:e.clientHeight}));
   await expect.poll(async()=>{const n=await call('kanvas.navigation.read',{sessionId,displayId});return n.viewers.some((v:any)=>v.viewport?.width===viewport.width&&v.viewport?.height===viewport.height&&v.viewport.contentOverflowsViewport===true);}).toBe(true);
   const g=await geometry();expect(g.every(p=>p.maxY>1)).toBe(true);
   const scroll=await frames.evaluateAll(es=>es.map(e=>{const s=(e as HTMLIFrameElement).contentDocument!.querySelector<HTMLElement>('.table-scroll')!;s.scrollTop=s.scrollHeight;return {rows:s.querySelectorAll('tbody tr').length,tabIndex:s.tabIndex,scrollTop:s.scrollTop};}));
   expect(scroll.every(p=>p.rows===100&&p.tabIndex===0&&p.scrollTop>0)).toBe(true);
   // Presence and navigation telemetry are independent asynchronous reports; require fresh exact dimensions, not their arrival order.
   await expect.poll(async()=>{const observed=await call('kanvas.update.status',{sessionId,requestId});return observed.delivery[displayId].paneFit.some((h:any)=>h.viewportSource==='reported'&&h.viewport.width===size.width&&h.viewport.height===size.height);}).toBe(true);
   const status=await call('kanvas.update.status',{sessionId,requestId});
   expect(status.delivery[displayId].paneFit.some((h:any)=>h.viewportSource==='reported'&&h.viewport.width===size.width&&h.viewport.height===size.height)).toBe(true);
   const navigation=await call('kanvas.navigation.read',{sessionId,displayId});expect(navigation.capabilities.fit).toBe(true);
   const reset=await call('kanvas.navigation.control',{sessionId,displayId,expectedRevision:revision,requestId:randomUUID(),navigation:{action:'fit'}});expect(reset.viewers.some((v:any)=>v.status==='applied')).toBe(true);
   receipts.push({size,geometry:g,scroll,delivery:status.delivery[displayId],navigation});await viewer.screenshot({path:info.outputPath('049-fit-'+size.width+'.png')});
  }
  await call('kanvas.publish',{sessionId,displayId,requestId:randomUUID(),view:{version:1,template:'number',data:{value:'42'}}});await expect(viewer.locator('.viewer-candidate iframe.split-pane')).toHaveCount(0);await expect(viewer.locator('.viewer-candidate [data-fit-scale]')).toHaveCount(0);
  expect((await sessionDetail(viewer,sessionId)).displays.find(d=>d.id===displayId)?.view?.template).toBe('number');await writeFile(info.outputPath('049-roundtrip.json'),JSON.stringify(receipts,null,2));await viewer.close();
 }finally{await client.close();}
});

test('0.49 production native appearance follows host and table links remain user initiated',async({page},info)=>{
 await page.addInitScript(()=>{
  if(window.top!==window)return;(window as any).__appearance=[];(window as any).__observers=[];
  (window as any).__computed=[];const gcs=window.getComputedStyle.bind(window);window.getComputedStyle=(element,pseudo)=>{const result=gcs(element,pseudo);if(element.matches('main,.viewer-shell,.account-overview'))(window as any).__computed.push({cls:element.className,bg:result.backgroundColor,stack:new Error().stack});return result;};(window as any).__frames=[]; const raf=window.requestAnimationFrame.bind(window),caf=window.cancelAnimationFrame.bind(window);window.requestAnimationFrame=callback=>{const item:any={stack:new Error().stack,ran:false};(window as any).__frames.push(item);const id=raf(time=>{item.ran=true;callback(time);});item.id=id;return id;};window.cancelAnimationFrame=id=>{const item=(window as any).__frames.findLast((f:any)=>f.id===id);if(item)item.cancelled=true;caf(id);};
  const Original=window.MutationObserver;window.MutationObserver=class extends Original{constructor(callback:MutationCallback){const record:any={calls:[],disconnected:false};(window as any).__observers.push(record);super((mutations,observer)=>{record.calls.push(mutations.slice(0,4).map(m=>({type:m.type,attr:m.attributeName,cls:(m.target as Element).className})));callback(mutations,observer);});}disconnect(){super.disconnect();}};
  window.KanvasNative={onmessage:null,postMessage(data:string){const r=JSON.parse(data);if(r.type==='window-appearance')(window as any).__appearance.push({background:r.payload.background,elements:[...document.querySelectorAll('main,.viewer-shell,.account-overview')].map(e=>({cls:e.className,bg:getComputedStyle(e).backgroundColor,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,hidden:!!e.closest('[aria-hidden="true"]')}))});queueMicrotask(()=>this.onmessage?.({data:JSON.stringify({id:r.id,...(r.type==='window-appearance'?{result:{applied:true}}:r.type==='shares'?{result:{items:[]}}:{error:'Fixture: native identity unavailable'})})}));}};
 });
 await register(page);const preferences=(await sessionApi<any>(page,'/api/preferences')).data;expect((await sessionApi(page,'/api/preferences','PATCH',{expectedRevision:preferences.revision,config:{theme:'system'}})).status).toBe(200);const sessionId=await createSession(page,'ALL7 host appearance',false),display=await createDisplay(page,sessionId,'Phone'),displayId=display.id;
 const appearance=()=>page.evaluate(()=>(window as any).__appearance.at(-1)?.background);
 const diagnostics=async()=>writeFile(info.outputPath('049-appearance-diagnostic.json'),JSON.stringify(await page.evaluate(()=>({history:(window as any).__appearance,observers:(window as any).__observers,frames:(window as any).__frames,computed:(window as any).__computed,elements:[...document.querySelectorAll('main,.viewer-shell,.account-overview')].map(e=>({cls:e.className,bg:getComputedStyle(e).backgroundColor,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,hidden:!!e.closest('[aria-hidden="true"]')}))})),null,2));
 await page.goto('/');await expect(page.locator('.account-overview')).toHaveClass(/theme-dark/);try{await expect.poll(appearance).toBe('#151515');}finally{await diagnostics();}
 const detail=await sessionDetail(page,sessionId);expect((await sessionApi(page,'/api/sessions/'+sessionId+'/config','PATCH',{expectedRevision:detail.session.configRevision,config:{theme:'light'}})).status).toBe(200);
 await publishPrepared(page,sessionId,[displayId],{version:1,template:'table',data:{columns:['链接','内容'],rows:[{'链接':'https://example.com/path?q=1','内容':'中文 <b>literal</b>'},{'链接':'javascript:alert(1)','内容':'unsafe text'},{'链接':'https://user:pass@example.com','内容':'credential URL'}]}});
 await page.goto('/view/'+sessionId+'/'+displayId);await expect(page.locator('.viewer-candidate .table-scroll')).toBeVisible();await expect.poll(appearance).toBe('#f9f9f9');
 const links=page.locator('.viewer-candidate .table-scroll a');await expect(links).toHaveCount(1);await expect(links).toHaveAttribute('href','https://example.com/path?q=1');await expect(links).toHaveAttribute('rel','noopener');await expect(page.locator('.viewer-candidate')).toContainText('中文 <b>literal</b>');await expect(page.locator('.viewer-candidate b')).toHaveCount(0);
 for(const mode of ['black','white']){const result=await sessionApi(page,'/api/sessions/'+sessionId+'/clear','POST',{displayIds:[displayId],requestId:randomUUID(),mode});expect(result.status).toBeLessThan(300);await expect(page.locator('[data-blank-mode="'+mode+'"]')).toBeVisible();await expect.poll(appearance).toBe(mode==='black'?'#000000':'#ffffff');}
 await page.goto('/');await expect(page.locator('.account-overview')).toHaveClass(/theme-dark/);try{await expect.poll(appearance).toBe('#151515');}finally{await diagnostics();}await page.emulateMedia({colorScheme:'light'});await expect.poll(appearance).toBe('#f9f9f9');await page.screenshot({path:info.outputPath('049-native-home.png')});
});

test('0.49 production MCP summaries, atomic report CAS and database default quotas',async({page,baseURL},info)=>{
 await register(page);const sessionId=await createSession(page,'Disposable report contract',false);
 const issued=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable report contract',scopes:['read','publish']});expect(issued.status).toBe(201);
 const client=new Client({name:'all7-reports-bundle',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+issued.data!.token}}}));
 const raw=async(operationId:string,args:Record<string,unknown>)=>client.callTool({name:'kanvas_operate',arguments:{operationId,arguments:args}});
 const call=async(operationId:string,args:Record<string,unknown>)=>{const r=await raw(operationId,args);expect(r.isError,JSON.stringify(r.structuredContent)).not.toBe(true);return (r.structuredContent as any).data;};
 try{
  const health=await(await page.request.get('/healthz')).json();expect(health.version).toBe('0.49.0');
  const account=await call('kanvas.account.details',{});expect(account).toMatchObject({tier:'trial',limits:{sessions:10,retainedViewsPerSession:100},quotaExempt:false});
  const limited=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable read-only guard',scopes:['read']});expect(limited.status).toBe(201);
  const reader=new Client({name:'all7-read-guard',version:'1'});await reader.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+limited.data!.token}}}));
  try{const denied=await reader.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.feedback.submit',arguments:{sessionId,requestId:randomUUID(),title:'Denied write',description:'Must not persist'}}});expect(denied.isError).toBe(true);}finally{await reader.close();}
  const wrong=await client.callTool({name:'kanvas_delete',arguments:{operationId:'kanvas.feedback.submit',arguments:{sessionId,requestId:randomUUID(),title:'Wrong dispatcher',description:'Must not persist'}}});expect(wrong.isError).toBe(true);
  expect((await call('kanvas.reports.read',{sessionId,fields:'summary',limit:200})).totalCount).toBe(0);
  const originals=[];for(const title of ['ALL7 report one','ALL7 report two'])originals.push(await call('kanvas.feedback.submit',{sessionId,requestId:randomUUID(),title,description:'原文 retained '+title}));
  const listed=await call('kanvas.reports.read',{sessionId,fields:'summary',limit:200,title:'ALL7 report'});expect(listed).toMatchObject({totalCount:2,hasMore:false});
  for(const r of listed.reports)expect(Object.keys(r).sort()).toEqual(['createdAt','id','kind','revision','status','title','updatedAt']);
  const pairs=listed.reports.map((r:any)=>({reportId:r.id,expectedRevision:r.revision}));
  const bad=await raw('kanvas.reports.update',{reports:[pairs[0],{...pairs[1],expectedRevision:999}],status:'investigating',note:'Disposable failed CAS'});expect(bad.isError).toBe(true);
  const unchanged=await call('kanvas.reports.read',{sessionId,fields:'full',limit:20});expect(unchanged.reports.every((r:any)=>r.revision===0&&r.status==='open'&&r.history.length===0)).toBe(true);
  const batch=await call('kanvas.reports.update',{reports:pairs,status:'investigating',note:'Disposable verified batch'});expect(batch).toMatchObject({atomic:true,updatedCount:2});
  for(const r of batch.reports)expect(Object.keys(r).sort()).toEqual(['id','revision','status','updatedAt']);
  const full=await call('kanvas.reports.read',{sessionId,fields:'full',limit:20});expect(full.reports.every((r:any)=>r.revision===1&&r.status==='investigating'&&r.history.length===1&&r.description==='原文 retained '+r.title)).toBe(true);
  const error=await raw('kanvas.window.overview',{});expect(error.isError).toBe(true);expect((error.structuredContent as any).error.callShape.requiredInputs).toEqual(['windowId']);
  await writeFile(info.outputPath('049-report-roundtrip.json'),JSON.stringify({version:health.version,quota:account.limits,summaries:listed,atomicBatch:batch,fullTextPreserved:true,failedBatchUnchanged:true,readOnlyAndWrongDispatcherWritesDenied:true,scope:'disposable registered test account; no real report mutations'},null,2));
 }finally{await client.close();}
});
