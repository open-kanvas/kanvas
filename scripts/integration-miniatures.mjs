/** DEV-only, no DB/app server. Run with node --import tsx under the shared build lock.
 * The source fixture imports the actual root FirstViewPreview -> Miniature -> Renderer.
 * All requests are fenced at BOTH Playwright and the Vite HTTP middleware.
 */
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium,devices} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cases,registered,schemaIds,allIds} from './integration-miniatures/cases.ts';
import {DEFAULT_CONFIG} from '../src/shared/preferences.ts';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const evidence=resolve(process.env.EVIDENCE??'/home/deploy/kanvas-20261202-evidence/integration/miniatures');
const port=Number(process.env.KANVAS_E2E_PORT??8896),origin='http://127.0.0.1:'+port;
const caseTimeout=12000,settleMs=600,budgetMs=12*60*1000;
const sourceSnapshot=execFileSync('git',['diff','--','src'],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
const started=Date.now();
const report={startedAt:new Date().toISOString(),sourceHead:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),sourceStatus:execFileSync('git',['status','--short'],{cwd:root,encoding:'utf8'}),config:DEFAULT_CONFIG,registered,registeredCount:registered.length,schemaIds,allIds,caseCount:cases.length,profiles:['desktop','touch-phone'],results:[],bootstrap:[],gaps:[],fatal:null,serverDenied:[],limits:{caseTimeout,settleMs,budgetMs},coverage:'Real Chromium production FirstViewPreview/Miniature/Renderer with production MiniatureContext. No authenticated app, private data, deployed build or live external assets; desktop and touch-phone viewport emulation only.'};
for(const path of ['src/client/FirstViewPreview.tsx','src/client/renderers/DisplayGrid.tsx','src/client/renderers/Renderer.tsx','src/shared/template-examples.ts','scripts/integration-miniatures.mjs','scripts/integration-miniatures/cases.ts','scripts/integration-miniatures/main.tsx']){
 const bytes=await readFile(resolve(root,path));(report.sourceHashes??={})[path]=createHash('sha256').update(bytes).digest('hex');
}
await mkdir(evidence,{recursive:true});await mkdir(resolve(evidence,'screenshots'),{recursive:true});
await writeFile(resolve(evidence,'cases.json'),JSON.stringify(cases,null,2));
const writeReport=async()=>{report.finishedAt=new Date().toISOString();report.elapsedMs=Date.now()-started;await writeFile(resolve(evidence,'matrix.json'),JSON.stringify(report,null,2));};
const staticPath=p=>/^\/(?:scripts\/integration-miniatures\/|src\/|node_modules\/|@|fonts\/|browser-icons\/|assets\/|icons\/|scene-assets\/)/.test(p);
const server=await createServer({root,configFile:false,plugins:[react(),{name:'miniature-no-backend',configureServer(server){server.middlewares.use((req,res,next)=>{const path=new URL(req.url,'http://localhost').pathname;if(path==='/api/map/config'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:{url:origin+'/fixture-map/{z}/{x}/{y}.png',attribution:'Offline fixture; tile pixels intentionally unavailable'}}));return;}if(!staticPath(path)){report.serverDenied.push({method:req.method,url:req.url});res.statusCode=403;res.end('Fixture: no application backend');return;}next();});}}],server:{host:'127.0.0.1',port,strictPort:true,hmr:false,proxy:{}},logLevel:'warn'});
let browser;
try{
 if(registered.length<110)report.gaps.push({kind:'registry-count',detail:'Unexpected registry below 110; inspect current canonical registry',count:registered.length});
 if(!registered.includes('checklist')||registered.includes('task-list'))report.gaps.push({kind:'canonical-checklist',detail:'Canonical checklist absent or retired task-list still registered'});
 await server.listen();browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
 for(const profile of report.profiles){
  const options=profile==='desktop'?{viewport:{width:1440,height:900},deviceScaleFactor:1}:{...devices['Pixel 7'],defaultBrowserType:undefined};
  delete options.defaultBrowserType;
  const context=await browser.newContext({...options,serviceWorkers:'block',acceptDownloads:false});
  let active={profile,id:'bootstrap',pageErrors:[],console:[],requests:[],responses:[],requestFailures:[],violations:[]};
  report.bootstrap.push(active);
  await context.routeWebSocket('**/*',socket=>{active.violations.push({kind:'websocket',url:socket.url()});socket.close();});
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),entry={url:req.url(),method:req.method(),type:req.resourceType()};
   const isExternal=url.origin!==origin;
   if(isExternal){active.requests.push({...entry,decision:'abort-external'});if(req.isNavigationRequest()||!['image','font','stylesheet','media'].includes(req.resourceType()))active.violations.push({kind:'external-active-request',...entry});await route.abort();return;}
   if(req.isNavigationRequest()&&url.pathname!=='/scripts/integration-miniatures/index.html'){active.violations.push({kind:'navigation',...entry});await route.abort();return;}
   if(url.pathname==='/api/map/config'&&req.method()==='GET'){active.requests.push({...entry,decision:'offline-map-config'});await route.continue();return;}
   if(!staticPath(url.pathname)||req.method()!=='GET'){
    const asset=url.pathname.startsWith('/fixture-map/');
    active.requests.push({...entry,decision:asset?'abort-offline-map-tile':'abort-private-or-unexpected'});
    if(!asset)active.violations.push({kind:'private-or-unexpected-request',...entry});
    await route.abort();return;
   }
   // Record every request, including source modules. No application proxy exists.
   active.requests.push({...entry,decision:'local-static'});await route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(caseTimeout);
  page.on('pageerror',e=>active.pageErrors.push(String(e)));
  page.on('console',msg=>{if(['error','warning'].includes(msg.type()))active.console.push({type:msg.type(),text:msg.text(),location:msg.location()});});
  page.on('response',r=>{if(r.status()>=400)active.responses.push({url:r.url(),status:r.status()});});
  page.on('requestfailed',r=>active.requestFailures.push({url:r.url(),error:r.failure()?.errorText}));
  page.on('popup',popup=>{active.violations.push({kind:'popup',url:popup.url()});void popup.close();});
  page.on('download',download=>{active.violations.push({kind:'download',name:download.suggestedFilename()});void download.cancel();});
  page.on('dialog',dialog=>{active.violations.push({kind:'dialog',message:dialog.message()});void dialog.dismiss();});
  await page.goto(origin+'/scripts/integration-miniatures/index.html',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>Boolean(window.miniatureHarness),null,{timeout:60000});
  for(const entry of cases){
   if(Date.now()-started>budgetMs)throw new Error('Global bounded runtime exceeded');
   active={profile,id:entry.id,template:entry.template,note:entry.note,pageErrors:[],console:[],requests:[],responses:[],requestFailures:[],violations:[],assertions:[],gaps:[],status:'running'};
   report.results.push(active);const began=Date.now();
   try{
    if(entry.validationError)throw new Error('Canonical/sample validation gap: '+entry.validationError);
    await page.evaluate(({view,key})=>window.miniatureHarness.render(view,key),{view:entry.view,key:profile+'-'+entry.id});
    await page.waitForFunction(()=>window.miniatureHarness.state.error||document.querySelector('.overview-miniature[data-mounted="true"] .render-surface, .overview-miniature[data-mounted="true"] .overview-static-preview'));
    const state=await page.evaluate(()=>window.miniatureHarness.state);if(state.error)throw new Error(state.error);
    // Wait for actual lazy renderers, not only the parent surface; bounded at 12s.
    await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.overview-miniature .content-empty')).some(x=>x.textContent.includes('Loading view')));
    await page.waitForTimeout(settleMs);
    active.dom=await page.evaluate(()=>{
     const frame=document.querySelector('.overview-miniature'),box=frame.getBoundingClientRect();
     const body=frame.querySelector('.render-body');
     return {mounted:frame.getAttribute('data-mounted'),box:{x:box.x,y:box.y,width:box.width,height:box.height},text:frame.textContent,bodyChildren:body?.childElementCount??0,renderSurfaces:frame.querySelectorAll('.render-surface').length,staticPreviews:frame.querySelectorAll('.overview-static-preview').length,media:Array.from(frame.querySelectorAll('video,audio')).map(x=>({tag:x.tagName,src:x.getAttribute('src')})),iframes:Array.from(frame.querySelectorAll('iframe')).map(x=>({src:x.getAttribute('src'),srcdoc:x.hasAttribute('srcdoc'),sandbox:x.getAttribute('sandbox'),title:x.title})),canvas:frame.querySelectorAll('canvas').length,svg:frame.querySelectorAll('svg').length,images:Array.from(frame.querySelectorAll('img')).map(x=>({src:x.currentSrc,complete:x.complete,width:x.naturalWidth})),touch:{maxTouchPoints:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches},viewport:{width:innerWidth,height:innerHeight}};
    });
    const assert=(name,ok)=>{active.assertions.push({name,pass:Boolean(ok)});if(!ok)active.violations.push({kind:'assertion',name});};
    assert('real root miniature mounted with nonzero box',active.dom.mounted==='true'&&active.dom.box.width>20&&active.dom.box.height>20);
    assert('no render boundary fallback',!active.dom.text.includes('This view could not be displayed'));
    assert('no browser uncaught exceptions',active.pageErrors.length===0);
    assert('no active audio/video elements',active.dom.media.length===0);
    assert('no external or unsandboxed embedded frame',active.dom.iframes.every(f=>f.srcdoc&&f.sandbox!==null&&!f.sandbox.includes('allow-scripts')&&!f.sandbox.includes('allow-same-origin')&&!f.src));
    assert('no private/session or navigation requests',active.violations.length===0);
    assert('miniature card stays within viewport',active.dom.box.x>=-1&&active.dom.box.x+active.dom.box.width<=active.dom.viewport.width+1);
    assert('no unsupported-template fallback',!active.dom.text.includes('Unsupported template'));
    if(entry.template==='split-screen')assert('miniature split panes do not create viewport iframes',active.dom.iframes.length===0);
    if(profile==='touch-phone')assert('real Chromium touch/coarse input emulation',active.dom.touch.maxTouchPoints>0&&active.dom.touch.coarse);
    if(entry.expectedStatic!==undefined){assert('exact expected static remote placeholders',active.dom.staticPreviews===entry.expectedStatic);assert('remote/nested fixture has zero iframes',active.dom.iframes.length===0);assert('remote URLs never requested',!active.requests.some(r=>r.decision==='abort-external'));}
    else assert('render body contains content',active.dom.bodyChildren>0);
    if(entry.requiredText)assert('required supplied content rendered',active.dom.text.includes(entry.requiredText));
    if(entry.id==='account-template')active.gaps.push('Canonical sample has no expanded HTML; iframe mounting alone does not prove custom content. See separate expanded-local case.');
    const missing=active.dom.images.filter(i=>!i.complete||i.width===0);if(missing.length)active.gaps.push({kind:'unavailable-image-pixels',images:missing});
    const blockedAssets=active.requests.filter(r=>['abort-external','abort-offline-map-tile'].includes(r.decision));if(blockedAssets.length)active.gaps.push({kind:'intentionally-offline-assets',requests:blockedAssets});
    if(active.responses.length)active.gaps.push({kind:'http-resource-errors',responses:active.responses});
    // Console errors remain visible and make coverage qualified, never silently filtered.
    if(active.console.length)active.gaps.push({kind:'browser-console-messages',messages:active.console});
    active.status=active.violations.length?'fail':active.gaps.length?'qualified':'pass';
    await page.locator('.fixture-card').screenshot({path:resolve(evidence,'screenshots',profile+'--'+entry.id+'.png'),timeout:caseTimeout});
   }catch(error){active.status='fail';active.error=String(error);try{await page.screenshot({path:resolve(evidence,'screenshots',profile+'--'+entry.id+'--failure.png'),timeout:3000});}catch{}}
   // Include events arriving during screenshot (font/layout settling), not only the earlier DOM snapshot.
   if(active.pageErrors.length||active.violations.length)active.status='fail';
   else if(active.status==='pass'&&(active.console.length||active.responses.length||active.requests.some(r=>r.decision!=='local-static'&&r.decision!=='offline-map-config')))active.status='qualified';
   active.elapsedMs=Date.now()-began;
   console.log(profile+' '+entry.id+': '+active.status);
   await writeReport();
  }
  await context.close();
 }
}catch(error){report.fatal=String(error);console.error(error);}
finally{
 await browser?.close();await server.close();
 for(const profile of report.profiles)for(const entry of cases)if(!report.results.some(r=>r.profile===profile&&r.id===entry.id))report.gaps.push({kind:'unexecuted',profile,id:entry.id});
 report.finalSourceHead=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const finalSnapshot=execFileSync('git',['diff','--','src'],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
 if(report.sourceHead!==report.finalSourceHead||sourceSnapshot!==finalSnapshot)report.gaps.push({kind:'source-changed-during-run',detail:'Source qualification cannot be bound to one tree; rerun after integration is stable.'});
 report.summary={pass:report.results.filter(r=>r.status==='pass').length,qualified:report.results.filter(r=>r.status==='qualified').length,fail:report.results.filter(r=>r.status==='fail').length,expected:cases.length*report.profiles.length,executed:report.results.length};
 for(const b of report.bootstrap)if(b.console.length||b.responses.length||b.requestFailures.length)report.gaps.push({kind:'bootstrap-resource-errors',profile:b.profile,console:b.console,responses:b.responses,requestFailures:b.requestFailures});
 report.ok=!report.fatal&&report.summary.fail===0&&report.gaps.length===0&&report.bootstrap.every(b=>b.pageErrors.length===0&&b.violations.length===0);
 await writeReport();
 const lines=['# Miniature integration matrix','',JSON.stringify(report.summary),'','Renderer sanity/security pass: '+report.ok,'','Qualified rows are NOT full asset-rendering passes. See matrix.json for all exact requests, errors, assertions and gaps.','',...report.results.map(r=>'- '+r.profile+' / '+r.id+': '+r.status+(r.error?' — '+r.error.split('\n')[0]:'')),...report.gaps.map(g=>'- GAP '+JSON.stringify(g))];
 await writeFile(resolve(evidence,'SUMMARY.md'),lines.join('\n')+'\n');
 process.exitCode=report.ok?0:1;
}
