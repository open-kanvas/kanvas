import {test,expect,register,createSession,createDisplay,publishPrepared,sessionApi} from './support';
test('home list keeps real previews bounded and cards remain the default',async({page},info)=>{
 test.setTimeout(120000);await register(page);
 const s=await createSession(page,'Bounded home preview',false),d=await createDisplay(page,s,'Preview');
 await publishPrepared(page,s,[d.id],{version:1,template:'fact',title:'Visible miniature',data:{text:'A real retained view'}});
 await page.goto('/');await expect(page.locator('.overview-layout-cards')).toBeVisible();
 const read=(await sessionApi<any>(page,'/api/preferences')).data;
 expect((await sessionApi(page,'/api/preferences','PATCH',{expectedRevision:read.revision,overview:{layout:'list',showThumbnail:true}})).status).toBe(200);
 await page.reload();await expect(page.locator('.overview-layout-list')).toBeVisible();
 const previews=[
  {version:1,template:'fact',title:'Fact',data:{text:'A real retained view'}},
  {version:1,template:'markdown',title:'Long content',data:{text:'# Heading '+('Long paragraph content. '.repeat(200))}},
  {version:1,template:'html',title:'Isolated HTML',data:{description:'Isolated preview content',html:'<main><h1>Isolated preview</h1><div class="overview-session">Content only</div></main>',css:'html,body,main,.overview-session{width:4000px!important;height:4000px!important;background:red}body{position:fixed;inset:0}'}},
 ];
 for(const view of previews){
 // Home intentionally previews the FIRST retained view, not the latest update.
 const previewSession=await createSession(page,'Preview '+view.template,false),previewDisplay=await createDisplay(page,previewSession,'Preview');
 await publishPrepared(page,previewSession,[previewDisplay.id],view as any);await page.reload();
 const card=page.locator('.overview-session[aria-label="Preview '+view.template+'"]');


 await expect(card.locator('.display-grid-canvas')).toBeVisible();
 const geometry=await card.evaluate(el=>({display:getComputedStyle(el).display,card:el.getBoundingClientRect().toJSON(),preview:el.querySelector('.overview-display-slot')!.getBoundingClientRect().toJSON()}));
 await info.attach('geometry',{body:JSON.stringify(geometry),contentType:'application/json'});
 await page.screenshot({path:info.outputPath('home-list-'+view.template+'.png')});
 expect(geometry.display).toBe('grid');expect(geometry.preview.width).toBeLessThanOrEqual(160);expect(geometry.preview.height).toBeLessThanOrEqual(91);expect(geometry.card.height).toBeLessThan(175);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 if(view.template==='html'){await expect(card.locator('.overview-miniature iframe')).toHaveAttribute('sandbox','');expect(await page.locator('.account-overview').evaluate(el=>getComputedStyle(el).position)).not.toBe('fixed');}
 }
 // Empty preview and no-display cards are also compact; preference persists across refresh.
 const empty=await createSession(page,'No displays',false);await page.reload();
 await expect(page.locator('.overview-no-display')).toBeVisible();
 expect(await page.locator('.overview-session').evaluateAll(es=>es.every(e=>e.getBoundingClientRect().height<175))).toBe(true);
 await page.screenshot({path:info.outputPath('home-list-final.png')});
 const next=(await sessionApi<any>(page,'/api/preferences')).data;
 expect((await sessionApi(page,'/api/preferences','PATCH',{expectedRevision:next.revision,overview:{layout:'cards'}})).status).toBe(200);
 await page.reload();await expect(page.locator('.overview-layout-cards')).toBeVisible();
 expect(await page.locator('.overview-session').first().evaluate(el=>getComputedStyle(el).display)).toBe('flex');

});
