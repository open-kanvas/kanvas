import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {randomUUID} from 'node:crypto';
import {test,expect,register,createSession,createDisplay,publishPrepared,sessionApi} from './support';
test('0.48 live preference push, true blank history and archive home remain usable',async({page,baseURL},info)=>{
 await register(page);const sessionId=await createSession(page,'0.48 integrated lifecycle',false),display=await createDisplay(page,sessionId,'Integrated screen');
 await publishPrepared(page,sessionId,[display.id],{version:1,template:'fact',data:{text:'Retained before blank'}});
 const issued=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable integrated acceptance',scopes:['read','publish']});expect(issued.status).toBe(201);
 const client=new Client({name:'integration-048-fixture',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+issued.data!.token}}}));
 const call=async(operationId:string,args:Record<string,unknown>,tool='kanvas_operate')=>{const result=await client.callTool({name:tool,arguments:{operationId,arguments:args}});expect(result.isError,JSON.stringify(result.structuredContent)).not.toBe(true);return (result.structuredContent as any).data;};
 try{
  await page.goto('/');await expect(page.locator('.overview-session')).toHaveCount(1);
  const preferences=await call('kanvas.preferences.read',{});
  await call('kanvas.preferences.update',{expectedRevision:preferences.revision,requestId:'live-list',overview:{layout:'list',showMetadata:true,showThumbnail:false}});
  await expect(page.locator('.overview-layout-list')).toBeVisible();await expect(page.locator('.overview-details-toggle')).toHaveCount(0);
  await expect(page.locator('.overview-counts')).toContainText('view');await page.screenshot({path:info.outputPath('048-live-list.png'),fullPage:true});
  await page.goto('/view/'+sessionId+'/'+display.id);await expect(page.getByText('Retained before blank',{exact:true})).toBeVisible();
  const before=(await call('kanvas.display.current',{sessionId,displayId:display.id})).revision;
  for(const mode of ['black','white','empty']){
   await call('kanvas.displays.clear',{sessionId,displayId:display.id,requestId:randomUUID(),mode});
   const blank=page.locator('[data-blank-mode="'+mode+'"]');await expect(blank).toBeVisible();await expect(blank).toHaveText('');expect(await blank.locator('*').count()).toBe(0);
   if(mode!=='empty')await expect(blank).toHaveCSS('background-color',mode==='black'?'rgb(0, 0, 0)':'rgb(255, 255, 255)');
   const rect=await blank.boundingBox();expect(rect).toMatchObject({x:0,y:0,width:page.viewportSize()!.width,height:page.viewportSize()!.height});
   await page.screenshot({path:info.outputPath('048-blank-'+mode+'.png')});
  }
  const current=await call('kanvas.display.current',{sessionId,displayId:display.id});
  await call('kanvas.display.navigate',{sessionId,displayId:display.id,revision:before,expectedRevisions:{[display.id]:current.revision},requestId:randomUUID()});
  await expect(page.getByText('Retained before blank',{exact:true})).toBeVisible();
  await call('kanvas.archive.create',{resource:'session',sessionId},'kanvas_delete');
  await expect(page).toHaveURL(baseURL+'/');await expect(page.locator('.account-overview')).toBeVisible();
  const fresh=await createSession(page,'Fresh after archive',false),next=await createDisplay(page,fresh,'Fresh display');await publishPrepared(page,fresh,[next.id],{version:1,template:'fact',data:{text:'Receiver still reachable'}});
  const inventory=await call('kanvas.devices.read',{});const device=inventory.devices.find((x:any)=>x.windows.some((w:any)=>w.connected)),window=device.windows.find((w:any)=>w.connected);
  await call('kanvas.window.present',{deviceId:device.id,windowId:window.id,sessionId:fresh,displayId:next.id,requestId:randomUUID()});
  await expect(page.getByText('Receiver still reachable',{exact:true})).toBeVisible();
  await call('kanvas.window.overview',{windowId:window.id,requestId:randomUUID()});await expect(page).toHaveURL(baseURL+'/');
 }finally{await client.close();}
});
