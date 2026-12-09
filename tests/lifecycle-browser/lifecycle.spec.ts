import {test,expect} from '@playwright/test';
const pageErrors=new WeakMap<object,string[]>();
test.beforeEach(async({page})=>{const errors:string[]=[];pageErrors.set(page,errors);page.on('pageerror',error=>errors.push(error.message));});
test.afterEach(async({page})=>{expect(pageErrors.get(page)??[]).toEqual([]);});
async function setup(page:any,mode:string,lockdown=false){
 page.on('pageerror',(error:Error)=>console.error('FIXTURE_PAGE_ERROR',error.stack));
 await page.addInitScript(()=>{class MockEventSource extends EventTarget{static OPEN=1;readyState=1;onopen:any;onmessage:any;onerror:any;constructor(public url:string){super();(window as any).streams??=[];(window as any).streams.push(this);setTimeout(()=>this.onopen?.(new Event('open')),30);}close(){this.readyState=2;}};(window as any).EventSource=MockEventSource;});
 const display:Record<string,any>={id:'display-one',sessionId:'session-one',name:'Screen',width:1280,height:720,pixelRatio:1,revision:2,viewportRevision:0,view:null,blankMode:mode,lockdown,held:false,online:true,updatedAt:new Date().toISOString()};
 await page.route('**/api/**',async(route:any)=>{const url=new URL(route.request().url()),path=url.pathname;let data:any={};
 if(path==='/api/device-privacy/status')data={locked:false};
 else if(path==='/api/auth/me')data={user:{id:'owner',username:'owner',displayName:'Owner'},csrfToken:'test',browserSessionId:'browser'};
 else if(path==='/api/devices/register')data={id:'device',name:'Screen',window:{id:'window',name:'Window',version:0}};
 else if(path==='/api/start')data={sessions:[],overview:{layout:'cards',showTitle:true,showMetadata:true,showSharing:true,showThumbnail:true},homeUrl:'/',config:{theme:'dark'}};
 else if(path==='/api/public/sessions/session-one')data={session:{id:'session-one',name:'Session',config:{theme:'dark'},publicRevision:1},displays:[display],serverNow:new Date().toISOString()};
 else if(path==='/api/sessions/session-one')data={session:{id:'session-one',name:'Session',ownerId:'owner',role:'owner',config:{theme:'dark',accent:'#abc'},configRevision:0},displays:[display],updates:[],interactions:[],members:[],datasets:[],assets:[]};
 else if(path.endsWith('/history'))data={entries:[],cursor:0};
 else if(path.endsWith('/browse')||path.endsWith('/filmstrip'))data={frames:[]};
 else if(path.endsWith('/viewers'))data={viewers:[]};
 else if(path.endsWith('/pointing'))data={enabled:false,revision:0,canPoint:false,pointers:[]};
 else if(path.endsWith('/observe'))data={revision:display.revision,ignored:false,toasts:[],annotations:[]};
 else if(path.endsWith('/picture-in-picture'))data=null;
 else if(path.endsWith('/report'))data={recorded:true};
 await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data})});});
 return display;
}
for(const mode of ['black','white','empty'])for(const kiosk of [false,true])test(mode+' blank '+(kiosk?'kiosk':'viewer')+' is chrome-free and paints',async({page})=>{
 await setup(page,mode,kiosk);const reports:any[]=[];page.on('request',r=>{if(r.url().endsWith('/report'))reports.push(r.postDataJSON());});await page.goto('/view/session-one/display-one');
 const blank=page.locator('[data-blank-mode="'+mode+'"]');await expect(blank).toBeVisible();await expect(blank).toHaveText('');expect(await blank.locator('*').count()).toBe(0);
 if(mode!=='empty')await expect(blank).toHaveCSS('background-color',mode==='black'?'rgb(0, 0, 0)':'rgb(255, 255, 255)');
 expect(await blank.boundingBox()).toMatchObject({x:0,y:0,width:1280,height:720});await expect.poll(()=>reports.some(r=>r.renderedRevision===2)).toBe(true);
 await page.screenshot({path:'../evidence/integration/blank-'+mode+'-'+kiosk+'.png'});
});
test('archive event leaves content for home and a new presentation command remains receivable',async({page})=>{
 await setup(page,'black');await page.goto('/view/session-one/display-one');await expect(page.locator('[data-blank-mode]')).toBeVisible();
 await page.evaluate(()=>{for(const s of (window as any).streams??[])if(s.url.includes('/sessions/'))s.dispatchEvent(new MessageEvent('change',{data:JSON.stringify({type:'ended',sessionId:'session-one'})}));});
 await expect(page).toHaveURL('/');await expect(page.locator('.account-overview')).toBeVisible();
 await page.evaluate(()=>{for(const s of (window as any).streams??[])if(s.url.includes('/devices/'))s.onmessage?.(new MessageEvent('message',{data:JSON.stringify({command:{id:'fresh-command',sessionId:'session-one',displayId:'display-one'}})}));});
 await expect(page).toHaveURL('/view/session-one/display-one');await expect(page.locator('[data-blank-mode]')).toBeVisible();
});

for(const mode of ['black','white','empty'])test(mode+' public blank is chrome-free',async({page})=>{await setup(page,mode);await page.goto('/public/session-one');const blank=page.locator('[data-blank-mode="'+mode+'"]');await expect(blank).toBeVisible();expect(await blank.locator('*').count()).toBe(0);expect(await blank.boundingBox()).toMatchObject({x:0,y:0,width:1280,height:720});if(mode!=='empty')await expect(blank).toHaveCSS('background-color',mode==='black'?'rgb(0, 0, 0)':'rgb(255, 255, 255)');});

const viewerPath='/view/session-one/display-one';
const fact={version:1,template:'fact',data:{text:'Authorized display content'}};

test('display retains its DOM during repeated losses and only notifies after a continuous minute',async({page})=>{
 const display=await setup(page,'ready');display.view=fact;
 await page.goto(viewerPath);const content=page.locator('.fact-text'),notice=page.locator('.display-connection-notice');await expect(content).toHaveText(fact.data.text);
 await content.evaluate(el=>el.setAttribute('data-continuity','original'));
 await page.clock.install();
 // Change only the stream: a successful snapshot during a retry is not an open stream.
 const stream=async(open:boolean)=>{await page.evaluate(open=>{const s=(window as any).streams.findLast((s:any)=>s.url.startsWith('/api/sessions/')&&s.readyState===1);if(open)s.onopen();else s.onerror();},open);};
 for(const duration of [20000,45000]){
  await stream(false);await page.clock.fastForward(duration);await expect(notice).toHaveCount(0);await expect(content).toHaveAttribute('data-continuity','original');
  await stream(true);await page.clock.runFor(100);
 }
 await stream(false);await page.clock.fastForward(58000);await expect(notice).toHaveCount(0);await page.clock.fastForward(2100);
 await expect(notice).toBeVisible();await expect(notice).toHaveCSS('pointer-events','none');await expect(content).toHaveAttribute('data-continuity','original');
 await stream(true);await expect(notice).toHaveCount(0);await expect(content).toHaveAttribute('data-continuity','original');
});

test('unknown checks never authorize a fresh viewer or undo a known lock',async({page})=>{
 const display=await setup(page,'ready');display.view=fact;let state:'open'|'unknown'|'denied'|'locked'='unknown',probes=0;
 await page.route('**/api/device-privacy/status',route=>{probes++;return state==='unknown'?route.abort():route.fulfill({status:state==='denied'?403:200,json:{data:{locked:state==='locked'}}});});
 await page.goto(viewerPath);const content=page.locator('.fact-text'),lock=page.locator('[data-privacy-state=locked]');
 await expect.poll(()=>probes).toBeGreaterThan(1);await expect(content).toHaveCount(0);
 state='open';await expect(content).toHaveText(fact.data.text);await content.evaluate(el=>el.setAttribute('data-continuity','original'));
 state='unknown';const prev=probes;await expect.poll(()=>probes).toBeGreaterThan(prev+1);await expect(content).toHaveAttribute('data-continuity','original');await expect(page.locator('.display-connection-notice')).toHaveCount(0);
 state='locked';await expect(lock).toBeVisible();await expect(content).toHaveCount(0);
 state='unknown';const lockedProbes=probes;await expect.poll(()=>probes).toBeGreaterThan(lockedProbes+1);await expect(lock).toBeVisible();await expect(content).toHaveCount(0);
 state='open';await expect(content).toHaveText(fact.data.text);await expect(lock).toHaveCount(0);
 state='denied';await expect(lock).toBeVisible();await expect(content).toHaveCount(0);
});

for(const size of [{width:1920,height:1080},{width:390,height:844}])test('changed highlight settles below the sticky header at '+size.width+'px',async({page},info)=>{
 await page.setViewportSize(size);const display=await setup(page,'ready');display.navigationRoot=1;
 const items=Array.from({length:85},(_,i)=>({id:'row'+i,number:i+1,title:'Step '+i,checked:false,detail:i===40?'A long detail line.\n'.repeat(180):'Short detail.'}));
 display.view={version:1,template:'checklist',data:{items,highlight:'row40'}};
 await page.goto(viewerPath);const rows=page.locator('.checklist-scroll');await expect(rows.locator('tr[aria-current]')).toContainText('A long detail line.');
 await expect.poll(()=>rows.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);
 // Start where a reader who has reached the end of the long note would be.
 await rows.evaluate(el=>{el.querySelector('tr[aria-current]')!.scrollIntoView({block:'end',behavior:'instant'});el.dispatchEvent(new Event('kanvas-explicit-scroll'));});
 display.view.data.highlight='row41';display.revision++;
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(rows.locator('[data-task-id=row40] .task-detail')).toHaveCount(0);await expect(rows.locator('tr[aria-current]')).toHaveAttribute('data-task-id','row41');
 const fits=()=>rows.evaluate(el=>{const row=el.querySelector('tr[aria-current]')!.getBoundingClientRect(),header=el.querySelector('th')!.getBoundingClientRect();return row.top>=header.bottom-1&&row.bottom<=el.getBoundingClientRect().bottom+1;});
 await expect.poll(fits).toBe(true);await page.waitForTimeout(1100);expect(await fits()).toBe(true);await page.screenshot({path:info.outputPath('settled-highlight.png')});
});

test('a session denial discards the visible view instead of retaining it as offline',async({page})=>{
 const display=await setup(page,'ready');display.view=fact;await page.goto(viewerPath);await expect(page.locator('.fact-text')).toHaveText(fact.data.text);
 await page.route('**/api/sessions/session-one?*',route=>route.fulfill({status:403,json:{error:{code:'FORBIDDEN',message:'Display access ended.'}}}));
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await expect(page.locator('.viewer-unavailable')).toBeVisible();await expect(page.locator('.fact-text,.display-connection-notice')).toHaveCount(0);
});
