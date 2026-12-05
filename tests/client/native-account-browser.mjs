// Isolated API/Android-bridge substitute: proves real core browser UI, not hardware/auth backend.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const origin='http://127.0.0.1:8917',output='/home/deploy/kanvas-20261204-evening-evidence/native/client-browser';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const session={id:'session-one',name:'Retained session',createdBy:'Owner',lastActivityAt:'2026-12-04T12:00:00Z',workspaceUrl:'/session/session-one',connectedDeviceCount:1,displayCount:1,sharing:'private',displays:[{id:'display-one',name:'Main display',viewerUrl:'/view/session-one/display-one',revision:1,width:1200,height:800,config:{},preview:null}]};
let checks=0;
async function fixture({native=true,restricted=false,signedOut=false,shares=false,tv=false,viewport={width:1280,height:900}}={}){
 const context=await browser.newContext({viewport,serviceWorkers:'block'}),page=await context.newPage(),requests=[],errors=[];
 page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({native,shares,tv})=>{
  class Stream{close(){}}window.EventSource=Stream;
  if(!native)return;
  window.__calls=[];window.__shares=shares?[{index:0,name:'Shared note',text:'Important context'}]:[];
  const capabilities={version:1,platform:tv?'tv':'phone',origin:location.origin,publicKey:'fixture-key',deviceId:'',installationId:'stable-installation',model:'Pixel 10',appName:'Kanvas Android',pushConfigured:false,bootAsked:true,bootEnabled:false};
  window.KanvasNative={onmessage:null,postMessage(data){const r=JSON.parse(data);window.__calls.push(r);let result={};if(r.type==='capabilities')result=capabilities;if(r.type==='bind')capabilities.deviceId=r.payload.deviceId;if(r.type==='forget-binding')capabilities.deviceId='';if(r.type==='shares')result={items:window.__shares};if(r.type==='clear-shares')window.__shares=[];queueMicrotask(()=>window.KanvasNative.onmessage({data:JSON.stringify({id:r.id,result})}));}};
 },{native,shares,tv});
 await page.route('**/api/**',async route=>{
  const r=route.request(),path=new URL(r.url()).pathname;requests.push({path,body:r.postData()?r.postDataJSON():null,headers:r.headers()});let data={};
  if(path==='/api/auth/me'){if(signedOut)return route.fulfill({status:401,json:{error:{message:'Signed out'}}});data={user:{id:'owner',username:'owner',displayName:'Owner'},browserSessionId:'browser-one',csrfToken:'fixture-csrf',...(restricted?{viewOnly:true,sessionId:'session-one'}:{})};}
  else if(path.includes('privacy'))data={locked:false};
  else if(path==='/api/start')data={theme:'light',consoleUrl:'/console',total:1,sessions:[session]};
  else if(path==='/api/devices/register')data={id:'device-one',name:'Kanvas Android',window:{id:'window-one',name:'Kanvas window',version:1}};
  else if(path==='/api/native/enroll')data={deviceId:'bound-grant'};
  else if(path==='/api/sessions')data=[{id:session.id,name:session.name}];
  else if(path==='/api/sessions/session-one')data={session:{id:session.id,name:session.name,config:{}},displays:session.displays,members:[],updates:[],assets:[],datasets:[],interactions:[]};
  else if(path.startsWith('/api/login/'))data={code:'ABCDEF',phonetic:['Alpha','Bravo','Charlie','Delta','Echo','Foxtrot'],status:'pending',expiresAt:new Date(Date.now()+300000).toISOString()};
  await route.fulfill({json:{data}});
 });
 return {context,page,requests,errors};
}
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const web=await fixture({native:false,viewport}),app=await fixture({viewport});
  for(const f of [web,app]){await f.page.goto(origin);await f.page.locator('.overview-session').waitFor();}
  await app.page.waitForFunction(()=>window.__calls.some(c=>c.type==='bind'));
  const geometry=async page=>page.locator('.overview-session').evaluateAll(items=>items.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
  assert.deepEqual(await geometry(app.page),await geometry(web.page));checks++;
  assert.equal(await app.page.locator('.native-panel').count(),0);assert.equal(await app.page.getByText('Pair this installation').count(),0);checks++;
  const registration=app.requests.find(r=>r.path==='/api/devices/register');assert.equal(registration.body.installationId,'stable-installation');assert.equal(registration.body.windowId,'native-stable-installation');assert.deepEqual(registration.body.nativeApp,{name:'Kanvas Android',model:'Pixel 10',platform:'phone'});checks++;
  const enroll=app.requests.find(r=>r.path==='/api/native/enroll');assert.equal(enroll.headers['x-kanvas-csrf'],'fixture-csrf');assert.equal(enroll.body.confirm,true);checks++;
  await app.page.screenshot({path:output+'/overview-'+viewport.width+'.png',fullPage:true});
  await app.page.reload();await app.page.waitForFunction(()=>window.__calls.some(c=>c.type==='bind'));const again=app.requests.filter(r=>r.path==='/api/devices/register').at(-1);assert.equal(again.body.windowId,registration.body.windowId);checks++;
  assert.deepEqual(app.errors,[]);assert.deepEqual(web.errors,[]);await app.context.close();await web.context.close();
 }
 for(const mode of ['restricted','signedOut']){
  const f=await fixture({[mode]:true});await f.page.goto(origin+'/view/session-one/display-one');await f.page.getByRole('heading',{name:'Sign in on this screen'}).waitFor();await f.page.waitForFunction(()=>window.__calls.some(c=>c.type==='forget-binding'));assert.equal(f.requests.filter(r=>r.path==='/api/native/enroll').length,0);assert.equal(f.requests.filter(r=>r.path==='/api/devices/register').length,0);assert.equal(await f.page.getByText('Pair this screen',{exact:true}).count(),0);checks++;await f.page.screenshot({path:output+'/'+mode+'.png'});await f.context.close();
 }
 const tv=await fixture({tv:true,viewport:{width:893,height:416}});await tv.page.goto(origin);await tv.page.locator('.overview-session').waitFor();await tv.page.waitForFunction(()=>document.documentElement.dataset.nativeTv==='true');await tv.page.keyboard.press('ArrowDown');assert.equal(await tv.page.evaluate(()=>document.activeElement.tagName),'A');await tv.page.screenshot({path:output+'/overview-tv.png',fullPage:true});checks++;await tv.context.close();
 const ordinary=await fixture({native:false,signedOut:true});await ordinary.page.goto(origin+'/view/session-one/display-one');try{await ordinary.page.getByText('Pair this screen',{exact:true}).waitFor();}catch(e){console.log('ordinary pairing diagnostic',await ordinary.page.locator('body').innerText(),ordinary.errors);throw e;}checks++;await ordinary.context.close();
 const share=await fixture({shares:true,viewport:{width:390,height:844}});await share.page.goto(origin);await share.page.getByRole('dialog').waitFor();await share.page.waitForFunction(()=>window.__calls.some(c=>c.type==='bind'));try{await share.page.getByLabel('Session',{exact:true}).selectOption('session-one');}catch(e){console.log('share diagnostic',await share.page.locator('body').innerText(),share.errors,await share.page.evaluate(()=>window.__calls));throw e;}await share.page.getByLabel('Display',{exact:true}).selectOption('display-one');await share.page.screenshot({path:output+'/share-phone.png',fullPage:true});await share.page.getByRole('button',{name:'Send to session',exact:true}).click();await share.page.getByRole('dialog').waitFor({state:'detached'});const calls=await share.page.evaluate(()=>window.__calls);assert.equal(calls.filter(c=>c.type==='share').length,1);assert.equal(calls.find(c=>c.type==='share').payload.sessionId,'session-one');assert.equal(await share.page.locator('.native-panel').count(),0);checks++;assert.deepEqual(share.errors,[]);await share.context.close();
 console.log(JSON.stringify({checks,status:'passed',evidence:'Real Chromium with isolated API and Android bridge substitutes; not hardware or server authorization proof.'}));
}finally{await browser.close();}
