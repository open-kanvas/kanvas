import {visualHelp} from '../src/server/visual-help.ts';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const philosophy=visualHelp({topic:'philosophy'}).view;
const evidence=resolve(process.env.EVIDENCE??'.work/readme-captures');await mkdir(evidence,{recursive:true});
const server=await createServer({plugins:[{name:'readme-help-fixture',configureServer(server){server.middlewares.use('/readme-philosophy.json',(_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(philosophy));});}}],server:{host:'127.0.0.1',port:Number(process.env.KANVAS_E2E_PORT??8895),strictPort:true},logLevel:'warn'});await server.listen();
let browser;
try{
 browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});const errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1'){external.push(url.origin);return route.abort();}return route.continue();});
 const results=[];
 for(const name of ['comparison','chart','table','code','itinerary','fact','recipe','flowchart','philosophy']){
  console.log('Capturing '+name);await page.goto('http://127.0.0.1:'+String(process.env.KANVAS_E2E_PORT??8895)+'/scripts/readme-captures/index.html?view='+name,{waitUntil:'domcontentloaded'});await page.waitForSelector('.render-surface');await page.waitForFunction(()=>document.documentElement.dataset.ready==='true'||document.documentElement.dataset.failed==='true');await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(500);
  const text=await page.locator('.render-surface').innerText();if(await page.getAttribute('html','data-failed')||text.includes('could not be displayed'))throw new Error('Renderer failed: '+name);
  if(name==='philosophy'&&!text.includes("Kanvas is your agent's screen."))throw new Error('Philosophy statement absent');
  await page.screenshot({path:resolve(evidence,name+'.png')});results.push({name,text,viewport:{width:1440,height:900}});
 }
 if(errors.length||external.length)throw new Error(JSON.stringify({errors,external}));await writeFile(resolve(evidence,'browser-receipt.json'),JSON.stringify({sourceHead:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),workingTreeDiff:execFileSync('git',['diff','--stat'],{encoding:'utf8'}),results,errors,external},null,2));
}catch(error){console.error({error:String(error)});throw error;}finally{await browser?.close();await server.close();}
