import {test,expect} from '@playwright/test';
test('overlapping navigation polls cannot roll back a newer applied command',async({page})=>{
 let reads=0;let releaseOld:()=>void=()=>{};const oldGate=new Promise<void>(r=>releaseOld=r);let sawOld=false;const acked:string[]=[];
 const snapshot=(version:number)=>({revision:1,version,commandId:'command-'+version,action:'page',viewerId:'fixture',mode:'independent',canNavigate:true,capabilities:{paging:true,pageCount:3},state:{page:version-1,scale:1,scroll:{x:0,y:0},query:'',match:0,highlight:''}});
 await page.route('**/api/**',async route=>{const path=new URL(route.request().url()).pathname;
 if(path.endsWith('/navigation')&&route.request().method()==='GET'){reads++;const old=reads===1;if(old){sawOld=true;await oldGate;}await route.fulfill({contentType:'application/json',body:JSON.stringify({data:snapshot(old?1:2)})});}
 else {if(path.endsWith('/ack'))acked.push(route.request().postDataJSON().commandId);await route.fulfill({contentType:'application/json',body:JSON.stringify({data:{ignored:false}})});}});
 await page.goto('/?navigation');await expect.poll(()=>sawOld).toBe(true);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kanvas:session-change',{detail:{sessionId:'fixture-session',displayId:'fixture-display',type:'display'}})));
 await expect(page.locator('[data-page]')).toHaveText('1');releaseOld();await page.waitForTimeout(300);await expect(page.locator('[data-page]')).toHaveText('1');
 expect(acked).not.toContain('command-1');
});