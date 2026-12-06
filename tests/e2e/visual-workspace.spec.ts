import {advancedChartExamples} from '../../src/shared/advanced-chart-examples';
import {samples} from '../../src/shared/template-examples';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {operationRequest} from '../mcp/requests.js';
import {randomUUID} from 'node:crypto';
import {test,expect,register,createSession,createDisplay,publishPrepared,sessionApi,openViewer,sessionDetail} from './support';

test('live picture in picture persists across host publishes and history, remains display-only and fits desktop phone and TV',async({page},info)=>{
 await register(page);const s=await createSession(page,'Inset acceptance'),a=await createDisplay(page,s,'Host'),b=await createDisplay(page,s,'Companion');
 await publishPrepared(page,s,[a.id],{version:1,template:'fact',data:{text:'Main content one'}});await publishPrepared(page,s,[b.id],{version:1,template:'number',data:{value:'42'}});
 const set=(body:unknown)=>sessionApi(page,'/api/sessions/'+s+'/displays/'+a.id+'/picture-in-picture','POST',body);
 expect((await set({requestId:randomUUID(),sourceDisplayId:b.id,position:'bottom-right',size:'medium'})).status).toBe(200);
 const viewer=await openViewer(page,s,a.id);await expect(viewer.locator('.picture-in-picture')).toContainText('42');
 await publishPrepared(page,s,[a.id],{version:1,template:'fact',data:{text:'Main content two'}});await publishPrepared(page,s,[b.id],{version:1,template:'number',data:{value:'84'}});
 await expect(viewer.locator('.picture-in-picture')).toContainText('84');
 const history=await sessionApi<any>(page,'/api/sessions/'+s+'/displays/'+a.id+'/history');
 expect((await sessionApi(page,'/api/sessions/'+s+'/navigate','POST',{displayIds:[a.id],direction:'back',requestId:randomUUID()})).status).toBe(200);
 await expect(viewer.locator('.picture-in-picture')).toContainText('84');
 expect((await set({requestId:randomUUID(),x:.99,y:.99,width:.95})).status).toBe(200);
 await expect.poll(async()=>viewer.locator('.picture-in-picture').evaluate(el=>{const b=el.getBoundingClientRect();return b.right<=innerWidth+1&&b.bottom<=innerHeight+1&&b.left>=0&&b.top>=0;})).toBe(true);
 expect(await viewer.locator('.picture-in-picture').evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('none');
 await viewer.screenshot({path:info.outputPath('inset-'+info.project.name+'.png')});
 if(info.project.name.startsWith('desktop')){await viewer.setViewportSize({width:1920,height:1080});await expect(viewer.locator('.picture-in-picture')).toBeVisible();await viewer.screenshot({path:info.outputPath('inset-tv.png')});}
 expect((await set({requestId:randomUUID(),sourceDisplayId:null})).status).toBe(200);await expect(viewer.locator('.picture-in-picture')).toHaveCount(0);
});

test('root lazily mounts fifty real first-view miniatures and static remote cards; gallery exposes real paging',async({page,baseURL},info)=>{
 test.setTimeout(180000);await register(page);const s=await createSession(page,'Fifty displays'),ids:string[]=[];
 for(let i=0;i<50;i++){const d=await createDisplay(page,s,'Display '+i);ids.push(d.id);}
 await publishPrepared(page,s,ids,{version:1,template:'fact',title:'Stable anchor',data:{text:'First recognizable view'}});
 await publishPrepared(page,s,[ids[0]],{version:1,template:'number',data:{value:'999'}});
 const remote=await createDisplay(page,s,'Remote static');await publishPrepared(page,s,[remote.id],{version:1,template:'website',data:{pages:[{url:'https://example.com/no-preview-request',title:'External page'}]}});
 const external:string[]=[];page.on('request',r=>{if(r.url().includes('example.com/no-preview-request'))external.push(r.url());});
 const start=Date.now();await page.goto('/');await expect(page.locator('.overview-miniature')).toHaveCount(52);
 await expect.poll(()=>page.locator('.overview-miniature[data-mounted="true"]').count()).toBeGreaterThan(0);const mounted=await page.locator('.overview-miniature[data-mounted="true"]').count();expect(mounted).toBeGreaterThan(0);expect(mounted).toBeLessThan(51);expect(Date.now()-start).toBeLessThan(15000);
 await expect(page.getByRole('link',{name:'Open Display 0 in Fifty displays',exact:true})).toContainText('First recognizable view');
 await page.locator('.overview-miniature').last().scrollIntoViewIfNeeded();await expect(page.locator('.overview-static-preview')).toContainText('website');expect(external).toEqual([]);
 await page.screenshot({path:info.outputPath('root-fifty-'+info.project.name+'.png')});
 if(info.project.name.startsWith('desktop')){await page.setViewportSize({width:1920,height:1080});await page.screenshot({path:info.outputPath('root-fifty-tv.png')});}
 const gallery=(await sessionApi<any>(page,'/api/sessions/'+s+'/displays','POST',{name:'Gallery',width:1280,height:720})).data!;await publishPrepared(page,s,[gallery.id],{version:1,template:'overview',data:{}});
 const viewer=await openViewer(page,s,gallery.id);await expect(viewer.getByRole('navigation',{name:'Overview pages'})).toContainText('Page 1 of 2');
 await expect(viewer.locator('.overview-card-caption>time')).toHaveCount(0);await expect(viewer.locator('.overview-account-actions')).toHaveCount(0);
 await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-render-status','ready');await expect(viewer.locator('.browsing-root')).toHaveAttribute('data-navigation-viewer',/.+/);await viewer.getByRole('button',{name:'Next',exact:true}).click();await expect(viewer.getByRole('navigation',{name:'Overview pages'})).toContainText('Page 2 of 2');
 await expect.poll(()=>viewer.locator('.browsing-root').getAttribute('data-navigation-version')).not.toBe('0');
 await viewer.locator('.overview-content').click({position:{x:4,y:4}});
 await viewer.keyboard.press('ArrowLeft');await expect(viewer.getByRole('navigation',{name:'Overview pages'})).toContainText('Page 1 of 2');
 await viewer.keyboard.press('ArrowRight');await expect(viewer.getByRole('navigation',{name:'Overview pages'})).toContainText('Page 2 of 2');
 await viewer.screenshot({path:info.outputPath('gallery-page-two-'+info.project.name+'.png')});
 const issued=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable gallery navigation',scopes:['read','publish'],sessionIds:[s]});expect(issued.status).toBe(201);
 const client=new Client({name:'gallery-acceptance',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL!),{requestInit:{headers:{Authorization:'Bearer '+issued.data!.token}}}));
 try{
  const call=async(operation:string,args:Record<string,unknown>)=>{const r=await client.callTool(operationRequest({name:'kanvas_operate',arguments:{operation,...args}}));expect(r.isError).not.toBe(true);return (r.structuredContent as {data:any}).data;};
  const target={sessionId:s,displayId:gallery.id},before=await sessionApi<any>(page,'/api/sessions/'+s+'/displays/'+gallery.id+'/history');
  const viewerId=await viewer.locator('.browsing-root').getAttribute('data-navigation-viewer');await expect.poll(async()=>{const r=await call('kanvas.navigation.read',{...target,viewerId});return r.state.page===2&&r.viewers.some((v:any)=>v.status==='applied');}).toBe(true);
  expect((await sessionApi(page,'/api/sessions/'+s+'/displays/'+gallery.id,'PATCH',{held:true})).status).toBe(200);
  const receipt=await call('kanvas.navigation.control',{...target,requestId:randomUUID(),navigation:{action:'page',page:1}});
  console.log('gallery agent receipt',JSON.stringify(receipt));
  await expect(viewer.getByRole('navigation',{name:'Overview pages'})).toContainText('Page 1 of 2');
  await expect.poll(async()=>{const r=await call('kanvas.navigation.read',target);return r.commandId===receipt.commandId&&r.viewers.some((v:any)=>v.status==='applied');}).toBe(true);
  expect((await sessionApi<any>(page,'/api/sessions/'+s+'/displays/'+gallery.id+'/history')).data).toEqual(before.data);
 }finally{await client.close();}

});


test('root covers varied real templates across thirty-seven sessions with fifty displays',async({page},info)=>{
 // This high-cardinality fixture needs KANVAS_MAX_SESSIONS_PER_ACCOUNT=50 on its isolated test process.
 test.setTimeout(240000);await register(page);
 const kinds=['chart','map','choropleth','clock','checklist','whiteboard','split-screen'];
 const templates:string[]=[];
 for(let i=0;i<37;i++){
  const response=await sessionApi<any>(page,'/api/sessions','POST',{name:'Recognition '+i});expect(response.status).toBe(200);
  const sessionId=response.data.id,detail=await sessionDetail(page,sessionId),display=detail.displays[0];
  const kind=kinds[i%kinds.length],view=kind==='choropleth'?advancedChartExamples.choropleth:(samples as any)[kind];expect(view,'Sample for '+kind).toBeTruthy();templates.push(kind);
  await publishPrepared(page,sessionId,[display.id],view);
  if(i<13){const extra=await sessionApi<any>(page,'/api/sessions/'+sessionId+'/displays','POST',{name:'Extra display',width:1280,height:720});expect(extra.status).toBe(200);await publishPrepared(page,sessionId,[extra.data.id],{version:1,template:'fact',data:{text:'Extra recognizable display'}});}
 }
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const started=Date.now();await page.goto('/');await expect(page.locator('.overview-miniature')).toHaveCount(50);await expect.poll(()=>page.locator('.overview-miniature[data-mounted="true"]').count()).toBeGreaterThan(0);
 const firstMs=Date.now()-started,mounted=await page.locator('.overview-miniature[data-mounted="true"]').count();expect(firstMs).toBeLessThan(15000);expect(mounted).toBeLessThan(50);
 for(let i=0;i<50;i+=5){await page.locator('.overview-miniature').nth(i).scrollIntoViewIfNeeded();await expect(page.locator('.overview-miniature').nth(i)).toHaveAttribute('data-mounted','true');}
 await expect(page.locator('.overview-miniature iframe')).toHaveCount(0);expect(errors).toEqual([]);
 console.log('root performance',JSON.stringify({sessions:37,displays:50,firstMs,mounted,templates:[...new Set(templates)],project:info.project.name}));
 await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:info.outputPath('root-varied-'+info.project.name+'.png')});
 if(info.project.name.startsWith('desktop')){await page.setViewportSize({width:1920,height:1080});await page.screenshot({path:info.outputPath('root-varied-tv.png')});}
});

test('canonical checklist stays live in PiP while inherited frame flags remain unset and root anchors stay first',async({page},info)=>{
 await register(page);const s=await createSession(page,'Checklist companion integration'),host=await createDisplay(page,s,'Main work'),inset=await createDisplay(page,s,'Checklist companion');
 await publishPrepared(page,s,[host.id],{version:1,template:'fact',data:{text:'Original stable host anchor'}});
 await publishPrepared(page,s,[inset.id],{version:1,template:'checklist',title:'Companion tasks',data:{items:[{id:'one',title:'First companion task',checked:false},{id:'two',title:'Second companion task',checked:false}]}});
 const checklist=(await sessionDetail(page,s)).displays.find(d=>d.id===inset.id)!.view!.data.checklistId;
 expect((await sessionApi(page,'/api/sessions/'+s+'/displays/'+host.id+'/picture-in-picture','POST',{requestId:randomUUID(),sourceDisplayId:inset.id,position:'top-right',size:'large'})).status).toBe(200);
 const viewer=await openViewer(page,s,host.id);await expect(viewer.locator('.picture-in-picture')).toContainText('First companion task');
 expect((await sessionApi(page,'/api/sessions/'+s+'/checklists/'+checklist,'PATCH',{requestId:randomUUID(),check:['one']})).status).toBe(200);
 await expect(viewer.locator('.picture-in-picture tr.is-done')).toHaveCount(1);
 await publishPrepared(page,s,[host.id],{version:1,template:'fact',data:{text:'Host moved on without replacing checklist'}});await expect(viewer.locator('.picture-in-picture tr.is-done')).toHaveCount(1);
 const source=(await sessionDetail(page,s)).displays.find(d=>d.id===inset.id)!.view!;for(const flag of ['showTitle','showCaption','showControls'])expect(Object.hasOwn(source,flag)).toBe(false);
 await viewer.screenshot({path:info.outputPath('checklist-pip-'+info.project.name+'.png')});
 await page.goto('/');await expect(page.getByRole('link',{name:'Open Main work in Checklist companion integration',exact:true})).toContainText('Original stable host anchor');
 await expect(page.locator('.overview-miniature .picture-in-picture')).toHaveCount(0);
});

test('small gallery explicitly restores a retained view on its source display',async({page},info)=>{
 await register(page);const s=await createSession(page,'Small gallery smoke'),a=await createDisplay(page,s,'Work'),g=await createDisplay(page,s,'Gallery');
 await publishPrepared(page,s,[a.id],{version:1,template:'fact',data:{text:'Retained first work'}});
 await publishPrepared(page,s,[a.id],{version:1,template:'fact',data:{text:'Latest live work'}});
 await publishPrepared(page,s,[g.id],{version:1,template:'overview',data:{}});
 const viewer=await openViewer(page,s,g.id);await expect(viewer.locator('.viewer-candidate')).toContainText('Retained first work');
 const card=viewer.locator('.viewer-candidate .retained-overview-group article').filter({hasText:'Retained first work'}).first();await expect(card).toBeVisible();await card.locator('button.overview-open').click();
 await expect(viewer.locator('.viewer-candidate')).toContainText('Retained first work');
 await expect.poll(async()=>(await sessionDetail(page,s)).displays.find(d=>d.id===a.id)!.view!.data.text).toBe('Retained first work');
 expect((await sessionDetail(page,s)).displays.find(d=>d.id===g.id)!.view!.template).toBe('overview');
 await viewer.screenshot({path:info.outputPath('small-gallery-'+info.project.name+'.png')});
});
