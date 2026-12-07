import {test,expect} from '@playwright/test';
const defaults={layout:'cards',showTitle:true,showMetadata:false,showSharing:true,showThumbnail:true};
const name='A very long session name that must stay readable without overflowing the compact overview card';
const sessions=Array.from({length:15},(_,i)=>({id:'session-'+i,name:i?'Session '+i:name,lastActivityAt:'2026-12-05T12:00:00Z',sharing:i%2?'private':'public',workspaceUrl:'/session/'+i,connectedDeviceCount:i,displayCount:i===2?0:4,viewCount:i===2?0:12,displays:i===2?[]:Array.from({length:4},(_,j)=>({id:'display-'+i+'-'+j,name:'Display '+j,viewerUrl:'/view/session-'+i+'/display-'+i+'-'+j,revision:1,width:1280,height:720,config:{theme:'light',accent:'#38bdf8'},preview:{version:1,template:'fact',title:'First view',data:{text:'Retained content'}}}))}));
async function fixture(page:any,overview:any=defaults){
 await page.route('**/api/start?*',(route:any)=>route.fulfill({json:{data:{theme:'light',overview,total:15,sessions}}}));
 await page.goto('/');await expect(page.locator('.overview-session')).toHaveCount(15);
}
for(const viewport of [{width:390,height:844},{width:893,height:416},{width:1280,height:720},{width:1920,height:1080}]){
 test('compact defaults at '+viewport.width+'x'+viewport.height,async({page},info)=>{
  await page.setViewportSize(viewport);await fixture(page);
  await expect(page.locator('.overview-session>.overview-card-actions .overview-details-toggle')).toHaveCount(0);
  await expect(page.locator('.overview-session>header .overview-activity')).toHaveCount(0);
  await expect(page.locator('.overview-session>.overview-card-actions .overview-sharing')).toHaveCount(15);
  await expect(page.locator('.overview-displays>li')).toHaveCount(14);
  const result=await page.evaluate(()=>{const grid=document.querySelector('.overview-sessions')!,cards=[...document.querySelectorAll('.overview-session')],title=cards[0].querySelector('h2 a')!;return {columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,sizes:cards.map(c=>({width:c.getBoundingClientRect().width,height:c.getBoundingClientRect().height})),overflow:document.documentElement.scrollWidth>innerWidth+1,title:{whiteSpace:getComputedStyle(title).whiteSpace,ellipsis:getComputedStyle(title).textOverflow,height:title.getBoundingClientRect().height},zoom:getComputedStyle(document.querySelector('.account-overview')!).zoom};});
  expect(result.overflow).toBe(false);expect(result.title.whiteSpace).toBe('normal');expect(result.title.height).toBeLessThanOrEqual(51);
  expect(new Set(result.sizes.map(x=>Math.round(x.height))).size).toBe(1);expect(new Set(result.sizes.map(x=>Math.round(x.width))).size).toBe(1);
  expect(result.columns).toBe(viewport.width===390?1:viewport.width===893?3:viewport.width===1280?4:7);
  expect(result.zoom).toBe('1');
  await page.screenshot({path:info.outputPath('overview-'+viewport.width+'.png'),fullPage:false});
 });
}
test('title list, all flags off fallback, thumbnail-only and metadata without Details',async({page})=>{
 await fixture(page,{...defaults,layout:'list',showThumbnail:false,showSharing:false});
 await expect(page.locator('.overview-display-slot')).toHaveCount(0);await expect(page.locator('.overview-sharing')).toHaveCount(0);
 expect(await page.locator('.overview-session').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(70);
 await page.unroute('**/api/start?*');await fixture(page,{...defaults,layout:'thumbnails',showMetadata:true,showDetails:true});
 await expect(page.locator('.overview-session>header')).toHaveCount(0);await expect(page.locator('.overview-card-actions')).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Open Display 0 in '+name,exact:true})).toBeVisible();
 await page.unroute('**/api/start?*');await fixture(page,{...defaults,showTitle:false,showThumbnail:false,showSharing:false});
 await expect(page.getByRole('link',{name:'Open '+name,exact:true})).toBeVisible();
 await page.unroute('**/api/start?*');await fixture(page,{...defaults,showMetadata:true,showDetails:true});
 await expect(page.locator('.overview-session>header .overview-activity')).toHaveCount(15);
 await expect(page.getByRole('button',{name:/details/i})).toHaveCount(0);
 await expect(page.locator('.overview-card-details')).toHaveCount(0);
 await expect(page.locator('.overview-counts').first()).toHaveText('0 connected devices · 4 displays · 12 views');

});
test('explicit overview zoom survives preference refresh and large text remains readable',async({page})=>{
 await page.setViewportSize({width:893,height:416});await fixture(page);
 for(const zoom of [.55,.75,1.25]){
  await page.locator('.account-overview').evaluate((el:any,value)=>{el.style.zoom=String(value);},zoom);
  await page.unroute('**/api/start?*');await page.route('**/api/start?*',route=>route.fulfill({json:{data:{theme:'light',overview:{...defaults,showMetadata:true},total:15,sessions}}}));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.overview-activity')).toHaveCount(15);
  expect(await page.locator('.account-overview').evaluate(el=>getComputedStyle(el).zoom)).toBe(String(zoom));
 }
 await page.evaluate(()=>{document.documentElement.style.fontSize='22px';});
 expect(await page.locator('.overview-session h2').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBe(24.75);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

for(const width of [390,893,1920])test('aligned compact list at '+width,async({page},info)=>{
 await page.setViewportSize({width,height:720});await fixture(page,{...defaults,layout:'list',showMetadata:true});
 const geometry=await page.locator('.overview-session').first().evaluate(el=>{const card=el.getBoundingClientRect(),header=el.querySelector('header')!.getBoundingClientRect(),thumbnail=el.querySelector('.overview-display-slot')!.getBoundingClientRect(),sharing=el.querySelector('footer')!.getBoundingClientRect();return {height:card.height,headerRight:header.right,thumbnailLeft:thumbnail.left,thumbnailTop:thumbnail.top,headerBottom:header.bottom,sharingLeft:sharing.left,overflow:document.documentElement.scrollWidth>innerWidth+1};});
 expect(await page.locator('.overview-no-display').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
 expect(geometry.height).toBeLessThan(175);expect(geometry.headerRight).toBeLessThan(geometry.thumbnailLeft);expect(geometry.thumbnailTop).toBeLessThan(geometry.headerBottom);expect(geometry.sharingLeft).toBeGreaterThan(geometry.headerRight);expect(geometry.overflow).toBe(false);
 expect(await page.locator('.overview-session').nth(3).evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThan(720);
 await page.screenshot({path:info.outputPath('list-'+width+'.png')});
});
test('zoom .55 leaves useful two-line card titles and preserves explicit zoom on event refresh',async({page},info)=>{
 await page.setViewportSize({width:1920,height:1080});await fixture(page);
 await page.locator('.account-overview').evaluate((el:HTMLElement)=>{el.style.zoom='.55';});
 const title=await page.locator('.overview-session h2').first().evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,font:parseFloat(getComputedStyle(el).fontSize)}));
 expect(title.width).toBeGreaterThan(130);expect(title.height).toBeGreaterThan(26);expect(title.font).toBe(18);
 await page.unroute('**/api/start?*');await page.route('**/api/start?*',route=>route.fulfill({json:{data:{theme:'light',overview:{...defaults,layout:'list',showMetadata:true},total:15,sessions}}}));
 for(const event of ['kanvas:overview-refresh','kanvas:return-live']){
  const response=page.waitForResponse(r=>r.url().includes('/api/start?'));
  await page.evaluate(event=>window.dispatchEvent(new Event(event)),event);await response;
 }
 await expect(page.locator('.overview-layout-list')).toBeVisible();
 expect(await page.locator('.account-overview').evaluate(el=>getComputedStyle(el).zoom)).toBe('0.55');
 await page.screenshot({path:info.outputPath('zoom-055-list.png')});
});
test('a delayed old refresh cannot replace newer preferences',async({page})=>{
 await fixture(page);await page.unroute('**/api/start?*');
 let release!:()=>void,firstSeen!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve;}),seen=new Promise<void>(resolve=>{firstSeen=resolve;});
 let request=0;
 await page.route('**/api/start?*',async route=>{
  const index=++request;if(index===1){firstSeen();await held;}
  await route.fulfill({json:{data:{theme:'light',overview:index===1?defaults:{...defaults,layout:'list',showMetadata:true},total:15,sessions}}});
 });
 await page.evaluate(()=>window.dispatchEvent(new Event('kanvas:overview-refresh')));await seen;
 await page.evaluate(()=>window.dispatchEvent(new Event('kanvas:overview-refresh')));
 await expect(page.locator('.overview-layout-list')).toBeVisible();
 const stale=page.waitForResponse(r=>r.url().includes('/api/start?'));release();await stale;
 await expect(page.locator('.overview-layout-list')).toBeVisible();
});
