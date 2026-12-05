import {createDisplay,createSession,expect,publishPrepared,register,test} from './support';

test('one actual login shares root and viewer with a persistent host-only cookie',async({page,context})=>{
 await register(page);const cookie=(await context.cookies()).find(c=>c.name==='kanvas')!;expect(cookie.expires-Date.now()/1000).toBeGreaterThan(89*86400);expect(cookie.httpOnly).toBe(true);expect(cookie.path).toBe('/');
 const s=await createSession(page,'Login continuity'),d=await createDisplay(page,s,'Same browser viewer');await publishPrepared(page,s,[d.id],{version:1,template:'fact',data:{text:'One sign-in across Kanvas'}});
 await page.goto(`/view/${s}/${d.id}`);await expect(page.locator('.viewer-shell')).toBeVisible();await expect(page.getByText('One sign-in across Kanvas',{exact:true})).toBeVisible();
 await page.goto('/');await expect(page.locator('main.account-overview')).toBeVisible();expect((await context.cookies()).find(c=>c.name==='kanvas')!.value).toBe(cookie.value);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:`${test.info().outputPath("screenshots")}/${test.info().project.name}-sessions.png`});
 await page.reload();await expect(page.locator('main.account-overview')).toBeVisible();
});
