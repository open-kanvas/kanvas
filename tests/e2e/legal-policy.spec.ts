import {test,expect} from './support';
import {emailRuntime,beginEmailConnector} from './email-oauth-fixture';
import {testPolicy} from '../fixtures/legal-policy';

for (const policy of [null,{...testPolicy,version:'2026-12-09'},{termsUrl:'',privacyUrl:' stray\u00a0link',version:' value '}]) test('policy '+(!policy?'unset':policy.termsUrl?'configured':'partial-malformed')+' for sign-in and OAuth',async({page,browser})=>{
  const h=await emailRuntime(policy);
  const connectorContext=await browser.newContext({viewport:page.viewportSize()!});
  try{
    const email='legal@example.invalid';
    await page.goto(h.base+'/start');
    await page.getByRole('button',{name:'Have a keyboard? Sign in with email instead',exact:true}).click();
    await page.getByLabel('Email address',{exact:true}).fill(email);
    await page.getByRole('button',{name:'Email a sign-in link'}).click();
    await expect.poll(()=>h.mail.length).toBe(1);
    await page.goto(h.mail.pop()!);
    const confirm=page.getByRole('button',{name:'Sign in on this device instead'});
    await expect(confirm).toBeEnabled();
    const accept=page.getByRole('checkbox',{name:/I accept/});
    if(policy){
      await expect(page.getByRole('link',{name:'Privacy Policy'})).toHaveAttribute('href',policy.privacyUrl);
      const terms=page.getByRole('link',{name:'Terms of Use'});
      if(policy.termsUrl)await expect(terms).toHaveAttribute('href',policy.termsUrl);else await expect(terms).toHaveCount(0);
      await expect(accept).not.toBeChecked();
    }else{
      await expect(accept).toHaveCount(0);await expect(page.getByRole('link',{name:/Privacy Policy|Terms of Use/})).toHaveCount(0);
    }
    await Promise.all([page.waitForURL(h.base+'/start'),confirm.click()]);
    expect((await page.request.get(h.base+'/api/auth/me')).status()).toBe(200);
    expect(await h.runtime.store.list('legal-acceptance')).toHaveLength(0);
    const origin=await connectorContext.newPage(),confirmation=await connectorContext.newPage();
    const c=await beginEmailConnector(h,origin), link=await c.request('oauth-'+email);
    await c.confirm(confirmation,link);await c.exchange();
    const records=await h.runtime.store.list('legal-acceptance');
    if(policy){expect(records).toHaveLength(1);for(const record of records)expect(record).toMatchObject(policy);}else expect(records).toEqual([]);
  }finally{await connectorContext.close();await page.close();await h.close();}
});

test('policy options failure does not prevent the connector request',async({page,browser,diagnostics})=>{
 const h=await emailRuntime(),context=await browser.newContext();
 try{
  const c=await beginEmailConnector(h,page);
  diagnostics.allowHttp(page,'/api/auth/options',503);
  await page.route('**/api/auth/options',route=>route.fulfill({status:503,body:'unavailable'}));
  await page.goto(c.url);await page.getByLabel('Email address',{exact:true}).fill('options@example.invalid');
  await page.getByRole('button',{name:'Continue with email',exact:true}).click();
  await expect.poll(()=>h.mail.length).toBe(1);
  await c.confirm(await context.newPage(),h.mail.pop()!);await c.exchange();
  expect(await h.runtime.store.list('legal-acceptance')).toEqual([expect.objectContaining(testPolicy)]);
 }finally{await context.close();await page.close();await h.close();}
});
