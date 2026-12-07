import {Store} from '../../src/server/store';
import {testDatabase} from '../postgres';
import {createDisplay,createSession,expect,publishPrepared,register,sessionApi,test} from './support';
test('root has safe nested previews and the same live tab can return from a display to overview',async({page})=>{
 await register(page);const s=await createSession(page,'Overview acceptance',false),d=await createDisplay(page,s,'Current display');
 await publishPrepared(page,s,[d.id],{version:1,template:'fact',title:'A current preview',data:{text:'42 · Current answer'}});
 await page.goto('/');await expect(page.getByRole('heading',{name:'Your sessions',exact:true})).toBeAttached();await expect(page.locator('.overview-miniature').getByText('42 · Current answer',{exact:true})).toBeVisible();await expect(page.getByText('This window is ready for your agent.')).toHaveCount(0);
 const sessionsBefore=(await sessionApi<any>(page,'/api/sessions')).data.length;
 await page.getByRole('link',{name:'Open Current display in Overview acceptance'}).click();await expect(page.locator('.viewer-shell')).toBeVisible();
 const inventory=()=>sessionApi<any>(page,'/api/devices');
 await expect.poll(async()=>{const devices=(await inventory()).data.devices;return devices.some((device:any)=>device.windows.some((w:any)=>w.connected&&w.current?.displayId===d.id));}).toBe(true);
 const devices=(await inventory()).data.devices,device=devices.find((device:any)=>device.windows.some((w:any)=>w.current?.displayId===d.id)),window=device.windows.find((w:any)=>w.current?.displayId===d.id);
 const path=`/api/devices/${device.id}/windows/${window.id}/overview`,response=page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='POST');
 const navigating=sessionApi<any>(page,path,'POST',{expectedVersion:window.version,requestId:crypto.randomUUID()}).catch(error=>{if(!/Execution context was destroyed/.test(String(error)))throw error;});expect((await response).status()).toBe(200);await navigating;
 await expect(page).toHaveURL(/\/$/);await expect(page.getByRole('heading',{name:'Your sessions',exact:true})).toBeAttached();
 await expect.poll(async()=>{const current=(await inventory()).data.devices.find((x:any)=>x.id===device.id).windows.find((x:any)=>x.id===window.id);return current.command?.status;}).toBe('applied');
 const current=(await inventory()).data.devices.find((x:any)=>x.id===device.id).windows.find((x:any)=>x.id===window.id);expect(current.current).toBeUndefined();expect((await sessionApi<any>(page,'/api/sessions')).data.length).toBe(sessionsBefore);
 await publishPrepared(page,s,[d.id],{version:1,template:'table',title:'Live table preview',data:{columns:['Name','Value'],rows:[['Alpha','42'],['Beta','43']]}});await page.reload();await expect(page.locator('.overview-miniature')).toContainText('42 · Current answer');await expect(page.locator('.overview-miniature')).not.toContainText('Alpha');
 await page.screenshot({path:`${test.info().outputPath("screenshots")}/${test.info().project.name}-overview-table.png`});
 await publishPrepared(page,s,[d.id],{version:1,template:'flowchart',title:'Live diagram preview',data:{nodes:[{id:'one',label:'Begin',shape:'terminal'},{id:'two',label:'Decide',shape:'decision'}],edges:[{from:'one',to:'two'}]}});await page.reload();await expect(page.locator('.overview-miniature')).toContainText('42 · Current answer');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:`${test.info().outputPath("screenshots")}/${test.info().project.name}-overview.png`});
 await page.goto('/');await expect(page.locator('main.account-overview')).toBeVisible();
});
test('empty overview is agent-first and never loads executable preview content',async({page})=>{
 await register(page);await page.goto('/');await expect(page.getByRole('heading',{name:'Give your conversation a canvas.'})).toBeVisible();await expect(page.getByRole('link',{name:'Connect your agent'})).toBeVisible();
 await page.goto('/');await expect(page.locator('main.account-overview')).toBeVisible();
 const s=await createSession(page,'Untrusted title',false),d=await createDisplay(page,s,'Safe display');await publishPrepared(page,s,[d.id],{version:1,template:'fact',title:'<img src=x onerror=alert(1)>',data:{text:'<script>bad()</script>'}});
 await page.goto('/');await expect(page.locator('.overview-miniature').getByText('<script>bad()</script>',{exact:true})).toBeVisible();await expect(page.locator('.overview-miniature img,.overview-miniature script,.overview-miniature iframe')).toHaveCount(0);
});
test('compact root cards paginate 51 sessions, preserve extra display links and refresh automatically',async({page})=>{
 await register(page);
 const runId=process.env.KANVAS_E2E_RUN_ID;if(!runId)throw new Error('Isolated browser run ID is required.');
 const userId=await page.evaluate(async()=> (await(await fetch('/api/auth/me')).json()).data.user.id as string);
 const fixtures=new Store(testDatabase(runId));try{await fixtures.ready;await fixtures.put('account-tier',{id:userId,tier:'free'});}finally{await fixtures.close();}
 for(let i=0;i<50;i++)expect((await sessionApi(page,'/api/sessions','POST',{name:`Root feedback session ${String(i).padStart(2,'0')}`,initialDisplay:false})).status).toBe(200);
 await createSession(page,'Root feedback preview session',false);

 const all=(await sessionApi<any>(page,'/api/start')).data;
 const s=all.sessions[0].id;
 const extra=await createDisplay(page,s,'Secondary display');
 const d=await createDisplay(page,s,'Primary display');
 await publishPrepared(page,s,[extra.id],{version:1,template:'fact',title:'Recognizable preview',data:{text:'A current visual'}});
 await page.goto('/');
 await expect(page.locator('.overview-session')).toHaveCount(50);
 await expect(page.getByRole('navigation',{name:'Session pages'})).toContainText('1–50 of 51');
 await expect(page.getByRole('button',{name:'Previous',exact:true})).toBeDisabled();
 await expect(page.locator('.overview-intro, .account-overview>footer')).toHaveCount(0);
 const card=page.locator('.overview-session').filter({has:page.getByRole('heading',{name:all.sessions[0].name,exact:true,includeHidden:true})});
 await expect(card.locator('.overview-details-toggle')).toHaveCount(0);
 const state=(await sessionApi<any>(page,'/api/sessions/'+s)).data;expect(state.displays.map((x:any)=>x.id)).toEqual(expect.arrayContaining([extra.id,d.id]));
 const layout=await page.locator('.overview-session').evaluateAll(cards=>cards.slice(0,2).map(card=>{const r=card.getBoundingClientRect();const head=card.querySelector('header')!.getBoundingClientRect();const preview=card.querySelector('.overview-display-slot')!.getBoundingClientRect();return {x:r.x,y:r.y,headX:head.x,previewX:preview.x,headY:head.y,previewY:preview.y};}));
 expect(layout[0].previewY).toBeGreaterThan(layout[0].headY);
 await expect(card.locator('.overview-displays>li')).toHaveCount(1);
 if(page.viewportSize()!.width>760){expect(layout[0].y).toBe(layout[1].y);expect(layout[1].x).toBeGreaterThan(layout[0].x);}else{expect(layout[0].x).toBe(layout[1].x);expect(layout[1].y).toBeGreaterThan(layout[0].y);}
 expect((await card.locator('.overview-miniature').first().boundingBox())!.height).toBeGreaterThan(50);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:`${test.info().outputPath("screenshots")}/${test.info().project.name}-50-sessions.png`});
 await page.goto('/view/'+s+'/'+d.id);await expect(page.locator('.viewer-shell')).toBeVisible();
 await page.goto('/');await page.getByRole('button',{name:'Next',exact:true}).click();
 await expect(page.locator('.overview-session')).toHaveCount(1);await expect(page.getByRole('navigation',{name:'Session pages'})).toContainText('51–51 of 51');await expect(page.getByRole('button',{name:'Next',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Previous',exact:true}).click();await expect(page.locator('.overview-session')).toHaveCount(50);
 await page.clock.install();await page.reload();await expect(page.locator('.overview-session')).toHaveCount(50);
 await publishPrepared(page,s,[d.id],{version:1,template:'fact',title:'Refreshed without footer',data:{text:'New current content'}});
 const detail=(await sessionApi<any>(page,'/api/sessions/'+s)).data;expect((await sessionApi(page,'/api/sessions/'+s+'/rename','POST',{name:'Automatically refreshed overview',expectedRevision:detail.session.configRevision})).status).toBe(200);
 const refresh=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/start');
 await page.clock.fastForward(30001);await refresh;
 await expect(page.getByRole('heading',{name:'Automatically refreshed overview',exact:true})).toBeVisible();
 await expect(page.locator('.overview-miniature').filter({hasText:'A current visual'})).toBeVisible();await expect(page.locator('.overview-miniature').filter({hasText:'New current content'})).toHaveCount(0);
});
