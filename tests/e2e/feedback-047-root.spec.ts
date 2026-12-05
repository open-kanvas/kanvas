import {test,expect,register,createSession,createDisplay,publishPrepared,sessionApi} from './support';
test('signed-in root survives reload with lean defaults and agent-configurable layouts',async({page},info)=>{
 await register(page);const s=await createSession(page,'Release 0.47 root acceptance',false),d=await createDisplay(page,s,'Review display');
 await publishPrepared(page,s,[d.id],{version:1,template:'fact',title:'First retained view',data:{text:'Synthetic release acceptance'}});
 await page.goto('/');const card=page.locator('.overview-session[aria-label="Release 0.47 root acceptance"]');
 await expect(card).toBeVisible();await expect(card.locator('.overview-sharing')).toBeVisible();await expect(card.locator('.overview-provenance,.overview-details-toggle')).toHaveCount(0);await expect(card.locator('.overview-displays>li')).toHaveCount(1);
 await page.reload();await expect(card).toBeVisible();expect((await sessionApi(page,'/api/auth/me')).status).toBe(200);await expect(page.locator('.workspace')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:info.outputPath('root-lean.png'),fullPage:true});
 const read=(await sessionApi<any>(page,'/api/preferences')).data;
 const update=await sessionApi<any>(page,'/api/preferences','PATCH',{expectedRevision:read.revision,overview:{layout:'list',showThumbnail:false,showDetails:true}});expect(update.status).toBe(200);
 await page.reload();await expect(page.locator('.overview-layout-list')).toBeVisible();await expect(card.locator('.overview-displays')).toHaveCount(0);await expect(card.locator('.overview-details-toggle')).toBeVisible();
 await card.locator('.overview-details-toggle').click();await expect(card.getByRole('region')).toBeVisible();await page.keyboard.press('Escape');await expect(card.locator('.overview-details-toggle')).toBeFocused();
 const next=(await sessionApi<any>(page,'/api/preferences')).data;expect((await sessionApi(page,'/api/preferences','PATCH',{expectedRevision:next.revision,overview:{layout:'thumbnails'}})).status).toBe(200);
 await page.reload();await expect(page.locator('.overview-layout-thumbnails')).toBeVisible();await expect(card.locator('.overview-displays>li')).toHaveCount(1);await expect(card.locator('h2')).toHaveCount(0);
 await page.screenshot({path:info.outputPath('root-thumbnails.png'),fullPage:true});
});
