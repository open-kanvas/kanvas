import {test,expect} from '@playwright/test';
test('closed OAuth completion stops timer and focus retries while retaining signed-in browser',async({page})=>{
 let oauthReads=0,completed=0;const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{const path=new URL(route.request().url()).pathname;let data:unknown={};let status=200;
 if(path==='/api/auth/options')data={emailSender:'fixture@example.invalid'};
 else if(path==='/api/auth/email/request')data={code:'123456',device:'Test browser',expiresAt:Date.now()+600000};
 else if(path==='/api/auth/email/status')data={status:'approved'};
 else if(path==='/api/auth/email/complete'){completed++;data={returnTo:'/',csrfToken:'test-only'};}
 else if(path.startsWith('/api/oauth/requests/')){oauthReads++;status=410;data=undefined;}
 else throw new Error('Unexpected fixture request '+path);
 await route.fulfill({status,contentType:'application/json',body:JSON.stringify(status===410?{error:{code:'REQUEST_CLOSED',message:'Stop polling this request. Return to your client and start a new Kanvas connection; your existing browser sign-in is unchanged.'}}:{data})});});
 await page.goto('/');await page.getByLabel('Email address').fill('fixture@example.invalid');await page.getByRole('button',{name:'Continue with email'}).click();
 await expect(page.getByText('This request expired. Start again from your agent.')).toBeVisible();
 await page.waitForTimeout(4500);await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('pageshow'));document.dispatchEvent(new Event('visibilitychange'));});await page.waitForTimeout(500);
 expect(oauthReads).toBe(1);expect(completed).toBe(1);expect(errors).toEqual([]);
});