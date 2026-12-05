import type { ReportPage } from '../../src/shared/reports';
import type { ReportRecord } from '../../src/shared/reports';
import { createDisplay } from './support';
import { createSession } from './support';
import { expect } from './support';
import { register } from './support';
import { sessionApi } from './support';
import { test } from './support';
import { openViewer } from './support';
import { publishPrepared } from './support';
import { waitForDisplay } from './support';
import { Client } from '@modelcontextprotocol/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { SEAT_LAYOUTS } from '../../src/shared/venue';
import { SIGN_TYPES } from '../../src/shared/venue';
import type { Page } from '@playwright/test';
import type { TestInfo } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { TEMPLATE_IDS } from '../../src/shared/types';
import type { AssetRecord } from '../../src/shared/types';
import type { ViewSpec } from '../../src/shared/types';
import { samples } from '../../src/shared/template-examples';
import { validateView } from '../../src/shared/view-schemas';
import { showViewHeading } from '../../src/shared/display-guidance';
import { sessionDetail } from './support';

test.describe("reports coverage 2", () => {


test('diagnostic quota drops are quiet and back off browser uploads',async({page})=>{
 await register(page);
 const statuses=await page.evaluate(async()=>{
  const me=await(await fetch('/api/auth/me')).json(),supportRef=sessionStorage.getItem('kanvas-diagnostic-reference');
  const results:number[]=[];
  for(let i=0;i<27;i++)results.push((await fetch('/api/diagnostics',{method:'POST',headers:{'Content-Type':'application/json','X-Kanvas-CSRF':me.data.csrfToken},body:JSON.stringify({supportRef,windowId:crypto.randomUUID(),events:Array.from({length:i<7?20:1},()=>({event:'startup'}))})})).status);
  return results;
 });
 expect(statuses).toEqual(Array(27).fill(200));
 const dropped=page.waitForResponse(r=>r.url().endsWith('/api/diagnostics')&&r.request().method()==='POST'&&r.request().postData()?.includes('js-error')===true);
 await page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'Quota probe must not be retained'})));
 const response=await dropped;expect(response.status()).toBe(200);expect((await response.json()).data).toMatchObject({accepted:0,rateLimited:true});
 const uploads:string[]=[];page.on('request',r=>{if(r.url().endsWith('/api/diagnostics')&&r.method()==='POST')uploads.push(r.url());});
 await page.evaluate(()=>window.dispatchEvent(new PopStateEvent('popstate')));
 // Cross the normal five-second upload interval: the quota pause must prevent another attempt.
 await page.waitForTimeout(6500);expect(uploads).toEqual([]);
});
});

test.describe("reports coverage 3", () => {

async function setup(page:Page,baseURL:string){
 await register(page);const sessionId=await createSession(page,'October 17 acceptance'),display=await createDisplay(page,sessionId,'Feature screen'),viewer=await openViewer(page,sessionId,display.id);
 const issued=await sessionApi<{token:string}>(page,'/api/tokens','POST',{name:'Disposable feature test',scopes:['read','publish']});
 const client=new Client({name:'feedback-acceptance',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',baseURL),{requestInit:{headers:{Authorization:'Bearer '+issued.data!.token}}}));
 const call=async(operationId:string,args:Record<string,unknown>={})=>{const r=await client.callTool({name:'kanvas_operate',arguments:{operationId,arguments:args}});expect(r.isError,JSON.stringify(r.structuredContent)).not.toBe(true);return (r.structuredContent as any).data;};
 const update=(operationId:string,args:Record<string,unknown>)=>call(operationId,{sessionId,displayId:display.id,...args});
 const current=()=>waitForDisplay(page,sessionId,display.id,d=>d.revision>0&&d.appliedRevision===d.revision);
 const show=async(template:any,data:Record<string,unknown>)=>{await publishPrepared(page,sessionId,[display.id],{version:1,template,data});return current();};
 return {sessionId,display,viewer,client,call,update,current,show};
}
async function photo(v:Page,info:TestInfo,name:string){for(let i=0;i<5&&await v.getByRole('button',{name:'Dismiss notification',exact:true}).count();i++)await v.getByRole('button',{name:'Dismiss notification',exact:true}).first().click();await v.locator('.viewer-candidate .render-surface').first().screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});expect(await v.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);}

async function fit(v:Page){
 await expect(v.locator('.fit-display')).toHaveAttribute('data-fit-scale',/^[0-9.]+$/);
 await v.waitForTimeout(200);
 const bounds=await v.locator('.fit-display').evaluate(box=>{const outer=box.getBoundingClientRect(),inner=box.firstElementChild!.getBoundingClientRect();const descendants=[...box.querySelectorAll<HTMLElement>('.seat,.menu-item,.menu-group article,.opening-hours>div,.sign-content')];return {scale:Number((box as HTMLElement).dataset.fitScale),fits:descendants.every(n=>{const b=n.getBoundingClientRect();return b.bottom<=outer.bottom+2&&b.right<=outer.right+2&&b.top>=outer.top-2&&b.left>=outer.left-2;}),height:inner.height,width:outer.width};});
 expect(bounds.scale).toBeGreaterThan(0);expect(bounds.scale).toBeLessThanOrEqual(1);
 // October26 supersedes shrinking menu text indefinitely: retain the font floor and expose scroll.
 if(!bounds.fits&&await v.locator('.menu-board').count()){
  const readable=await v.locator('.fit-display').evaluate(box=>({scrollable:getComputedStyle(box).overflow==='auto'&&box.scrollHeight>box.clientHeight,font:parseFloat(getComputedStyle(box.querySelector('.menu-item h3')!).fontSize)*Number((box as HTMLElement).dataset.fitScale)}));
  expect(readable.scrollable).toBe(true);expect(readable.font).toBeGreaterThanOrEqual(19.9);
 }else expect(bounds.fits,JSON.stringify(bounds)).toBe(true);
}

test('unchecked consent gives actionable feedback and never submits',async({page})=>{
 let consumed=0;await page.route('**/api/auth/email/inspect',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({data:{email:'test@example.test',originatingDevice:{code:'123456',device:'Your test device',createdAt:new Date().toISOString(),expiresAt:Date.now()+600000}}})}));
 await page.route('**/api/auth/email/consume',route=>{consumed++;return route.fulfill({contentType:'application/json',body:JSON.stringify({data:{approved:true}})});});
 await page.goto('/#email-signin='+ 'a'.repeat(43));await page.getByRole('button',{name:'Approve requesting device'}).click();await expect(page.getByRole('alert')).toContainText('Accept the Terms');expect(consumed).toBe(0);
 await page.getByRole('checkbox').first().check();await page.getByRole('button',{name:'Approve requesting device'}).click();await expect(page.getByRole('alert')).toContainText('code matches');expect(consumed).toBe(0);
 await page.getByRole('checkbox').nth(1).check();await page.getByRole('button',{name:'Approve requesting device'}).click();await expect(page.getByRole('status')).toContainText('requesting device is approved');expect(consumed).toBe(1);
});
});
