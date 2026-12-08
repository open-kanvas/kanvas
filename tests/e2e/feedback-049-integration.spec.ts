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
 const view=(rows:number)=>({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'table',showTitle:false,data:{columns:['Value','Meaning'],rows:Array.from({length:rows},(_,i)=>({Value:String(i),Meaning:'保留内容 '+i+' https://example.com/'})),pageSize:100}}}))}});
 const receipts:any[]=[];
 try{
  const missing=await call('kanvas.publish',{sessionId,displayId,requestId:randomUUID(),view:view(8)});
  expect(missing.delivery[displayId].paneFit[0]).toMatchObject({viewportSource:'device-type-fallback',device:'unknown'});receipts.push({missing:missing.delivery[displayId]});
  const viewer=await openViewer(page,sessionId,displayId);await waitForDisplay(page,sessionId,displayId,d=>d.online&&d.appliedRevision===d.revision);
  const frames=viewer.locator('.viewer-candidate iframe.split-pane');
  const geometry=()=>frames.evaluateAll(es=>es.map(e=>{const f=e as HTMLIFrameElement;return {width:f.clientWidth,height:f.clientHeight,scale:Number(f.dataset.fitScale),maxX:Number(f.dataset.fitOverflowX),maxY:Number(f.dataset.fitOverflowY),measured:f.dataset.fitMeasured,fitWidth:Number(f.dataset.fitWidth),fitHeight:Number(f.dataset.fitHeight)};}));
  for(const size of [{width:960,height:540},{width:390,height:844},{width:1920,height:1080}]){
   await viewer.setViewportSize(size);
   const requestId=randomUUID();const published=await call('kanvas.publish',{sessionId,displayId,requestId,view:view(100)});const revision=published.revisions[displayId];
   await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision',String(revision));
   await expect.poll(async()=>{const g=await geometry();return g.length===4&&g.every(p=>p.measured==='true'&&p.fitWidth===p.width&&p.fitHeight===p.height&&p.scale>=.65&&p.scale<=1);}).toBe(true);
   const viewport=await viewer.locator('.viewer-candidate .browsing-root').evaluate(e=>({width:e.clientWidth,height:e.clientHeight}));
   await expect.poll(async()=>{const n=await call('kanvas.navigation.read',{sessionId,displayId});return n.viewers.some((v:any)=>v.viewport?.width===viewport.width&&v.viewport?.height===viewport.height&&v.viewport.contentOverflowsViewport===true);}).toBe(true);
   const g=await geometry();expect(g.every(p=>p.maxY>1)).toBe(true);
   const scroll=await frames.evaluateAll(es=>es.map(e=>{const s=(e as HTMLIFrameElement).contentDocument!.querySelector<HTMLElement>('.table-scroll')!;s.scrollTop=s.scrollHeight;return {rows:s.querySelectorAll('tbody tr').length,tabIndex:s.tabIndex,scrollTop:s.scrollTop};}));
   expect(scroll.every(p=>p.rows===100&&p.tabIndex===0&&p.scrollTop>0)).toBe(true);
   const status=await call('kanvas.update.status',{sessionId,requestId});
   expect(status.delivery[displayId].paneFit.some((h:any)=>h.viewportSource==='reported'&&h.viewport.width===size.width&&h.viewport.height===size.height)).toBe(true);
   const navigation=await call('kanvas.navigation.read',{sessionId,displayId});expect(navigation.capabilities.fit).toBe(true);
   const reset=await call('kanvas.navigation.control',{sessionId,displayId,expectedRevision:revision,requestId:randomUUID(),navigation:{action:'fit'}});expect(reset.viewers.some((v:any)=>v.status==='applied')).toBe(true);
   receipts.push({size,geometry:g,scroll,delivery:status.delivery[displayId],navigation});await viewer.screenshot({path:info.outputPath('049-fit-'+size.width+'.png')});
  }
  await call('kanvas.publish',{sessionId,displayId,requestId:randomUUID(),view:{version:1,template:'number',data:{value:'42'}}});await expect(viewer.locator('.viewer-candidate iframe.split-pane')).toHaveCount(0);await expect(viewer.locator('.viewer-candidate [data-fit-scale]')).toHaveCount(0);
  await writeFile(info.outputPath('049-roundtrip.json'),JSON.stringify(receipts,null,2));await viewer.close();
 }finally{await client.close();}
});

test('0.49 production native appearance follows host and table links remain user initiated',async({page},info)=>{
 await page.addInitScript(()=>{
  if(window.top!==window)return;(window as any).__appearance=[];
  window.KanvasNative={onmessage:null,postMessage(data:string){const r=JSON.parse(data);if(r.type==='window-appearance')(window as any).__appearance.push(r.payload.background);queueMicrotask(()=>this.onmessage?.({data:JSON.stringify({id:r.id,...(r.type==='window-appearance'?{result:{applied:true}}:r.type==='shares'?{result:{items:[]}}:{error:'Fixture: native identity unavailable'})})}));}};
 });
 await register(page);const sessionId=await createSession(page,'ALL7 host appearance',false),display=await createDisplay(page,sessionId,'Phone'),displayId=display.id;
 const appearance=()=>page.evaluate(()=>(window as any).__appearance.at(-1));
 await page.goto('/');await expect(page.locator('.account-overview')).toBeVisible();await expect.poll(appearance).toBe('#151515');
 const detail=await sessionDetail(page,sessionId);expect((await sessionApi(page,'/api/sessions/'+sessionId+'/config','PATCH',{expectedRevision:detail.session.configRevision,config:{theme:'light'}})).status).toBe(200);
 await publishPrepared(page,sessionId,[displayId],{version:1,template:'table',data:{columns:['链接','内容'],rows:[{'链接':'https://example.com/path?q=1','内容':'中文 <b>literal</b>'},{'链接':'javascript:alert(1)','内容':'unsafe text'},{'链接':'https://user:pass@example.com','内容':'credential URL'}]}});
 await page.goto('/view/'+sessionId+'/'+displayId);await expect(page.locator('.viewer-candidate .table-scroll')).toBeVisible();await expect.poll(appearance).toBe('#f9f9f9');
 const links=page.locator('.viewer-candidate .table-scroll a');await expect(links).toHaveCount(1);await expect(links).toHaveAttribute('href','https://example.com/path?q=1');await expect(links).toHaveAttribute('rel','noopener');await expect(page.locator('.viewer-candidate')).toContainText('中文 <b>literal</b>');await expect(page.locator('.viewer-candidate b')).toHaveCount(0);
 for(const mode of ['black','white']){const result=await sessionApi(page,'/api/sessions/'+sessionId+'/clear','POST',{displayIds:[displayId],requestId:randomUUID(),mode});expect(result.status).toBeLessThan(300);await expect(page.locator('[data-blank-mode="'+mode+'"]')).toBeVisible();await expect.poll(appearance).toBe(mode==='black'?'#000000':'#ffffff');}
 await page.goto('/');await expect(page.locator('.account-overview')).toBeVisible();await expect.poll(appearance).toBe('#151515');await page.emulateMedia({colorScheme:'light'});await expect.poll(appearance).toBe('#f9f9f9');await page.screenshot({path:info.outputPath('049-native-home.png')});
});
