import {randomUUID} from 'node:crypto';
import {test,expect,register,createSession,createDisplay,publishPrepared,sessionApi} from './support';
test('explicit decision details survive the warning cap, expiry and reconnect then dismiss across receivers',async({page,context},info)=>{
 await register(page);const sessionId=await createSession(page,'Decision lifetime acceptance'),display=await createDisplay(page,sessionId,'Decision receiver');
 await publishPrepared(page,sessionId,[display.id],{version:1,template:'fact',data:{text:'Synthetic decision lifetime fixture'}});
 await page.goto('/view/'+sessionId+'/'+display.id);await expect(page.locator('.viewer-shell')).toBeVisible();
 const second=await context.newPage();await second.goto('/view/'+sessionId+'/'+display.id);await expect(second.locator('.viewer-shell')).toBeVisible();
 const created=await sessionApi<any>(page,'/api/sessions/'+sessionId+'/decisions','POST',{requestId:randomUUID(),kind:'decision',title:'Review this synthetic change',preview:'Persistent private detail',timeoutSeconds:3,urgency:'urgent'});expect(created.status).toBe(200);const itemId=created.data.item.id;
 const show=async(durationMs:number|null)=>{const result=await sessionApi(page,'/api/sessions/'+sessionId+'/decisions/show','POST',{itemId,displayId:display.id,durationMs});expect(result.status).toBe(200);};
 const detail=(p:typeof page)=>p.locator('.decision-detail-toast').filter({hasText:'Decision deadline:'});
 await show(20000);await expect(detail(page)).toBeVisible();await page.waitForTimeout(16500);await expect(detail(page)).toBeVisible();await expect(detail(page)).toContainText('Status: expired');await expect(detail(page)).toBeHidden({timeout:8000});
 await show(null);await expect(detail(page)).toBeVisible();await expect(detail(second)).toBeVisible();await page.reload();await expect(detail(page)).toBeVisible();await expect(detail(page)).toContainText('deadline changes its outcome');await page.screenshot({path:info.outputPath('decision-persistent-expired.png'),fullPage:true});
 await detail(page).getByRole('button',{name:'Dismiss notification',exact:true}).click();await expect(detail(page)).toHaveCount(0);await expect(detail(second)).toHaveCount(0);await second.reload();await expect(detail(second)).toHaveCount(0);await second.close();
});
