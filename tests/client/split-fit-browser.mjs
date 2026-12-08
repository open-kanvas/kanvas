import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const out=process.env.EVIDENCE_DIR;await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:2});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('browser console:',m.text());});
try{
 await page.route('http://127.0.0.1:8950/',route=>route.fulfill({status:200,contentType:'text/html',body:"<!doctype html><html><head><script type=\"module\">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script></head><body></body></html>"}));await page.route('**/api/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:{user:null}})}));await page.goto('http://127.0.0.1:8950');
 await page.evaluate(async()=>{
  window.renderTest=(await import('/tests/client/split-fit-fixture.tsx')).mount();
  window.renderTest({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'table',showTitle:false,data:{columns:['Value','Meaning'],rows:Array.from({length:8},(_,i)=>({Value:String(i),Meaning:'Exact supplied content '+i}))}}}))}});
 });
 await page.waitForFunction(()=>document.querySelectorAll('iframe[data-fit-measured="true"]').length===4&&window.ready>0);
 const measure=()=>page.evaluate(()=>Array.from(document.querySelectorAll('iframe.split-pane')).map(f=>({width:f.clientWidth,height:f.clientHeight,scale:Number(f.dataset.fitScale),maxX:Number(f.dataset.fitOverflowX),maxY:Number(f.dataset.fitOverflowY)})));
 const tv=await measure();assert.equal(tv.length,4);assert(tv.some(p=>p.scale<1),'overflowing table must actually auto-scale');for(const p of tv){assert(p.width<=480&&p.height<=270);assert(p.scale>=.65&&p.scale<=1);assert(Number.isFinite(p.maxY));}
 await page.screenshot({path:out+'/split-tv.png'});
 const proof=await page.evaluate(async()=>{const {paneOverflow}=await import('/src/client/renderers/split-pane-fit.ts');return paneOverflow(document.getElementById('fixture'));});assert.equal(proof.pending,false);assert.equal(proof.maxY,Math.max(...tv.map(p=>p.maxY)));
 await page.evaluate(()=>window.renderTest({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'table',showTitle:false,data:{columns:['Value','Meaning'],rows:Array.from({length:100},(_,i)=>({Value:String(i),Meaning:'Retained dense row '+i})),pageSize:100}}}))}}));
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('iframe.split-pane')).every(f=>f.dataset.fitMeasured==='true'&&Number(f.dataset.fitScale)===.65&&Number(f.dataset.fitOverflowY)>1));
 const dense=await measure();assert(dense.every(p=>p.maxY>1));
 const scrollProof=await page.evaluate(()=>Array.from(document.querySelectorAll('iframe.split-pane')).map(f=>{const s=f.contentDocument.querySelector('.table-scroll');s.scrollTop=s.scrollHeight;return {scrollTop:s.scrollTop,tabIndex:s.tabIndex,rows:s.querySelectorAll('tbody tr').length};}));assert(scrollProof.every(p=>p.scrollTop>0&&p.tabIndex===0&&p.rows===100),'minimum-scale content must remain available in a keyboard-focusable scroll region');

 await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>window.innerWidth===390&&Array.from(document.querySelectorAll('iframe.split-pane')).every(f=>f.clientWidth===195&&f.clientHeight===422&&f.dataset.fitMeasured==='true'&&Number(f.dataset.fitWidth)===f.clientWidth&&Number(f.dataset.fitHeight)===f.clientHeight));const phone=await measure();assert(phone.every(p=>p.scale>=.65&&p.width<200));
 await page.screenshot({path:out+'/split-phone.png'});
 await page.setViewportSize({width:1920,height:1080});await page.waitForFunction(()=>window.innerWidth===1920&&Array.from(document.querySelectorAll('iframe.split-pane')).every(f=>f.clientWidth===960&&f.clientHeight===540&&f.dataset.fitMeasured==='true'&&Number(f.dataset.fitWidth)===f.clientWidth&&Number(f.dataset.fitHeight)===f.clientHeight));const desktop=await measure();assert(desktop.every(p=>p.scale>=.65));
 await page.evaluate(()=>window.renderTest({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'number',data:{value:'42'}}}))}}));
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('iframe.split-pane')).every(f=>f.dataset.fitMeasured==='true'&&Number(f.dataset.fitScale)>=.65));const simple=await measure();console.log('simple pane metrics',simple);assert(simple.every(p=>p.scale===1&&p.maxX<=1&&p.maxY<=1));

 await page.evaluate(()=>window.renderTest({version:1,template:'number',data:{value:'42'}}));await page.waitForFunction(()=>!document.querySelector('iframe.split-pane'));assert.equal(await page.locator('[data-fit-scale]').count(),0);
 assert.deepEqual(errors,[]);await writeFile(out+'/browser-measurements.json',JSON.stringify({tv,dense,phone,desktop,simple,proof,scrollProof,errors},null,2));console.log('PASS split TV 960x540@2, phone, desktop, standalone unchanged');
}catch(error){console.log('fixture failure',error);console.log(JSON.stringify(await page.evaluate(()=>({ready:window.ready,frames:Array.from(document.querySelectorAll('iframe')).map(f=>({title:f.title,scale:f.dataset.fitScale,measured:f.dataset.fitMeasured,text:f.contentDocument?.body.innerText.slice(0,200),overflow:Array.from(f.contentDocument?.body.querySelectorAll('*')??[]).filter(e=>e.scrollHeight-e.clientHeight>1||e.scrollWidth-e.clientWidth>1).map(e=>({tag:e.tagName,class:e.className,ch:e.clientHeight,sh:e.scrollHeight,cw:e.clientWidth,sw:e.scrollWidth,rect:e.getBoundingClientRect().toJSON()}))}))})),null,2));throw error;}finally{await browser.close();}
