import {test,expect} from '@playwright/test';
const pageErrors=new WeakMap<object,string[]>();
test.beforeEach(async({page})=>{const errors:string[]=[];pageErrors.set(page,errors);page.on('pageerror',error=>errors.push(error.message));});
test.afterEach(async({page})=>{expect(pageErrors.get(page)??[]).toEqual([]);});
async function setup(page:any,mode:string,lockdown=false){
 page.on('pageerror',(error:Error)=>console.error('FIXTURE_PAGE_ERROR',error.message));
 await page.addInitScript(()=>{class MockEventSource extends EventTarget{static OPEN=1;readyState=1;onopen:any;onmessage:any;onerror:any;constructor(public url:string){super();(window as any).streams??=[];(window as any).streams.push(this);setTimeout(()=>this.onopen?.(new Event('open')),30);}close(){this.readyState=2;}};(window as any).EventSource=MockEventSource;});
 const display={id:'display-one',sessionId:'session-one',name:'Screen',width:1280,height:720,pixelRatio:1,revision:2,viewportRevision:0,view:null,blankMode:mode,lockdown,held:false,online:true,updatedAt:new Date().toISOString()};
 await page.route('**/api/**',async(route:any)=>{const url=new URL(route.request().url()),path=url.pathname;let data:any={};
 if(path==='/api/auth/me')data={user:{id:'owner',username:'owner',displayName:'Owner'},csrfToken:'test',browserSessionId:'browser'};
 else if(path==='/api/devices/register')data={id:'device',name:'Screen',window:{id:'window',name:'Window',version:0}};
 else if(path==='/api/start')data={sessions:[],overview:{layout:'cards',showTitle:true,showMetadata:true,showSharing:true,showThumbnail:true},homeUrl:'/',config:{theme:'dark'}};
 else if(path==='/api/public/sessions/session-one')data={session:{id:'session-one',name:'Session',config:{theme:'dark'},publicRevision:1},displays:[display],serverNow:new Date().toISOString()};
 else if(path==='/api/sessions/session-one')data={session:{id:'session-one',name:'Session',ownerId:'owner',role:'owner',config:{theme:'dark',accent:'#abc'},configRevision:0},displays:[display],updates:[],interactions:[],members:[],datasets:[],assets:[]};
 else if(path.endsWith('/history'))data={entries:[],cursor:0};
 else if(path.endsWith('/browse')||path.endsWith('/filmstrip'))data={frames:[]};
 else if(path.endsWith('/viewers'))data={viewers:[]};
 else if(path.endsWith('/report'))data={recorded:true};
 await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data})});});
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
