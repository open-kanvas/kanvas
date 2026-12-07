import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage();
try{
 await page.route('http://127.0.0.1:8950/',route=>route.fulfill({status:200,contentType:'text/html',body:"<!doctype html><html><head><script type=\"module\">import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script></head><body></body></html>"}));await page.route('**/api/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:{user:null}})}));await page.goto('http://127.0.0.1:8950');
 await page.evaluate(async()=>{
  document.body.innerHTML='';document.documentElement.style.background='rgb(21,21,21)';window.appearances=[];
  window.KanvasNative={onmessage:null,postMessage(data){const r=JSON.parse(data);window.appearances.push(r.payload.background);queueMicrotask(()=>this.onmessage?.({data:JSON.stringify({id:r.id,result:{applied:true}})}));}};
  window.stopAppearance=(await import('/src/client/native-appearance.ts')).installNativeAppearance();
 });
 await page.waitForFunction(()=>window.appearances.at(-1)==='#151515');
 await page.evaluate(()=>{const shell=document.createElement('main');shell.className='viewer-shell';shell.style.cssText='width:100px;height:100px;background:rgb(249,249,249)';document.body.append(shell);});
 await page.waitForFunction(()=>window.appearances.at(-1)==='#f9f9f9');
 for(const [css,hex] of [['rgb(0,0,0)','#000000'],['rgb(255,255,255)','#ffffff']]){await page.evaluate(css=>document.querySelector('main').style.background=css,css);await page.waitForFunction(hex=>window.appearances.at(-1)===hex,hex);}
 await page.evaluate(()=>{const frame=document.createElement('iframe');document.body.append(frame);frame.contentDocument.body.style.background='red';});await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.appearances.at(-1)),'#ffffff');
 await page.evaluate(()=>{const surface=document.createElement('section');surface.className='render-surface theme-light';surface.style.background='rgb(240,240,240)';surface.style.width='100px';surface.style.height='100px';document.querySelector('main').append(surface);});await page.waitForFunction(()=>window.appearances.at(-1)==='#f0f0f0');
 await page.evaluate(()=>{document.querySelector('main').remove();const overview=document.createElement('main');overview.className='account-overview theme-dark';overview.style.cssText='height:100px;background:rgb(21,21,21)';overview.innerHTML='<section class="render-surface theme-light" style="height:50px;background:rgb(249,249,249)">thumbnail</section>';document.body.append(overview);});await page.waitForFunction(()=>window.appearances.at(-1)==='#151515');
 await page.evaluate(()=>document.querySelector('main').style.background='rgb(249,249,249)');await page.waitForFunction(()=>window.appearances.at(-1)==='#f9f9f9');await page.evaluate(()=>document.querySelector('main').remove());
 await page.evaluate(()=>{document.documentElement.style.background='transparent';const style=document.createElement('style');style.textContent='@media(prefers-color-scheme:dark){body{background:rgb(21,21,21)}}@media(prefers-color-scheme:light){body{background:rgb(249,249,249)}}';document.head.append(style);});await page.emulateMedia({colorScheme:'light'});await page.waitForFunction(()=>window.appearances.at(-1)==='#f9f9f9');await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>window.appearances.at(-1)==='#151515');
 await page.evaluate(()=>window.stopAppearance());console.log('PASS host theme, session light, black/white, home return; iframe colour ignored');
}finally{await browser.close();}
