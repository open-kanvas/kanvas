import {test,expect} from '@playwright/test';
const defaults={layout:'cards',showTitle:true,showMetadata:false,showSharing:true,showDetails:false,showThumbnail:true};
const name='A very long session name that must stay on one line without overflowing the compact overview card';
const sessions=Array.from({length:15},(_,i)=>({id:'session-'+i,name:i?'Session '+i:name,lastActivityAt:'2026-12-05T12:00:00Z',sharing:i%2?'private':'public',workspaceUrl:'/session/'+i,connectedDeviceCount:i,displayCount:i===2?0:4,displays:i===2?[]:Array.from({length:4},(_,j)=>({id:'display-'+i+'-'+j,name:'Display '+j,viewerUrl:'/view/session-'+i+'/display-'+i+'-'+j,revision:1,width:1280,height:720,config:{theme:'light',accent:'#38bdf8'},preview:{version:1,template:'fact',title:'First view',data:{text:'Retained content'}}}))}));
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
  expect(result.overflow).toBe(false);expect(result.title.whiteSpace).toBe('nowrap');expect(result.title.ellipsis).toBe('ellipsis');expect(result.title.height).toBeLessThan(28);
  expect(new Set(result.sizes.map(x=>Math.round(x.height))).size).toBe(1);expect(new Set(result.sizes.map(x=>Math.round(x.width))).size).toBe(1);
  expect(result.columns).toBe(viewport.width===390?1:viewport.width===893?4:viewport.width===1280?6:10);
  expect(result.zoom).toBe('1');
  await page.screenshot({path:info.outputPath('overview-'+viewport.width+'.png'),fullPage:false});
 });
}
test('title list, all flags off fallback, thumbnail-only and metadata/details accessibility',async({page})=>{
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
 const button=page.getByRole('button',{name:'Session details for '+name,exact:true});await button.click();
 const details=page.getByRole('region',{name:'Session details for '+name,exact:true});await expect(details).toBeFocused();
 await expect(details.getByRole('link',{name:'Display 3',exact:true})).toBeVisible();
 await page.keyboard.press('Shift+Tab');await expect(details.getByRole('button',{name:'Close details'})).toBeFocused();
 await page.keyboard.press('Tab');await expect(details.getByRole('link',{name:'Display 0',exact:true})).toBeFocused();
 await page.keyboard.press('Escape');await expect(button).toBeFocused();await expect(details).toBeHidden();
});
test('explicit overview zoom survives preference refresh and large text remains readable',async({page})=>{
 await page.setViewportSize({width:893,height:416});await fixture(page);
 for(const zoom of [.75,1.25]){
  await page.locator('.account-overview').evaluate((el:any,value)=>{el.style.zoom=String(value);},zoom);
  await page.unroute('**/api/start?*');await page.route('**/api/start?*',route=>route.fulfill({json:{data:{theme:'light',overview:{...defaults,showMetadata:true},total:15,sessions}}}));
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.overview-activity')).toHaveCount(15);
  expect(await page.locator('.account-overview').evaluate(el=>getComputedStyle(el).zoom)).toBe(String(zoom));
 }
 await page.evaluate(()=>{document.documentElement.style.fontSize='22px';});
 expect(await page.locator('.overview-session h2').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBe(22);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
