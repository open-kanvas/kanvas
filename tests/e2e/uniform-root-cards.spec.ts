import type {Page} from '@playwright/test';
import {Store} from '../../src/server/store';
import {testDatabase} from '../postgres';
import {test,expect,register,sessionApi} from './support';

const longName='A very long session title with planning and analysis across multiple teams — '.repeat(2).trim();
async function fixture(page:Page){
 await register(page);
 const userId=await page.evaluate(async()=> (await(await fetch('/api/auth/me')).json()).data.user.id);
 const store=new Store(testDatabase(process.env.KANVAS_E2E_RUN_ID!));
 try{await store.ready;await store.put('account-tier',{id:userId,tier:'free'});}finally{await store.close();}
 const sessions=[];
 for(const [name,count] of [[longName,7],['Short',0],['One display',1],['Two displays',2],['Three displays',3],['Another concise title',0]] as const){
  const result=await sessionApi<any>(page,'/api/sessions','POST',{name,initialDisplay:false});expect(result.status).toBe(200);const s=result.data;
  for(let n=0;n<count;n++){const made=await sessionApi<any>(page,'/api/sessions/'+s.id+'/displays','POST',{name:n===6?'Seventh extra display — full destination':'Display '+(n+1)+' with a long full name',width:1280,height:720});expect(made.status).toBeLessThan(300);}
  sessions.push(s);
 }
 // Real API data plus deliberately heterogeneous safe metadata exercises layout only.
 await page.route('**/api/start?*',async route=>{const response=await route.fetch(),body=await response.json();body.data.theme='light';body.data.overview={layout:'cards',showTitle:true,showMetadata:true,showSharing:true,showDetails:true,showThumbnail:true};body.data.sessions.forEach((x:any,i:number)=>{if(x.id!==sessions[0].id)x.sharing=['private','shared','team','public'][i%4];});const s=body.data.sessions.find((x:any)=>x.id===sessions[0].id);s.createdBy='A long creator name that must remain reachable in details';s.agentConnections=[{id:'fixture',started:true,selfReported:{agent:'Agent name '.repeat(12),model:'Long model metadata'},inferred:{},conflicts:[]}];await route.fulfill({response,json:body});});
 await page.goto('/');await expect(page.locator('.overview-session')).toHaveCount(6);
 return sessions;
}

test('uniform mixed cards preserve geometry, full names, metadata and every display',async({page},info)=>{
 test.setTimeout(120000);const sessions=await fixture(page);
 const cards=page.locator('.overview-session');
 const metrics=await cards.evaluateAll(elements=>({columns:getComputedStyle(elements[0].parentElement!).gridTemplateColumns.split(' ').length,cards:elements.map(e=>{const r=e.getBoundingClientRect();return {width:r.width,height:r.height};})}));
 expect(Math.max(...metrics.cards.map(c=>c.width))-Math.min(...metrics.cards.map(c=>c.width))).toBeLessThan(1);
 expect(Math.max(...metrics.cards.map(c=>c.height))-Math.min(...metrics.cards.map(c=>c.height))).toBeLessThan(1);
 expect(metrics.columns).toBeGreaterThanOrEqual(1);if(info.project.name==='phone-chromium')expect(metrics.columns).toBe(1);if(info.project.name==='tv-css')expect(metrics.columns).toBe(4);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(await cards.evaluateAll(es=>es.every(e=>{const c=e.getBoundingClientRect();return [...e.querySelectorAll('.overview-card-actions a,.overview-card-actions button,.overview-sharing')].every(x=>{const r=x.getBoundingClientRect();return r.top>=c.top&&r.bottom<=c.bottom&&r.left>=c.left&&r.right<=c.right;});}))).toBe(true);
 const card=cards.filter({has:page.locator('h2',{hasText:longName})});
 await expect(card.locator('.overview-displays>li')).toHaveCount(1);
 expect(await cards.locator('.overview-static-preview').evaluateAll(es=>es.every(e=>e.getBoundingClientRect().height<=e.parentElement!.getBoundingClientRect().height+1))).toBe(true);
 await expect(card.locator('h2 a')).toHaveAccessibleName(longName);
 expect(await card.locator('h2 a').evaluate(e=>e.getBoundingClientRect().height<=parseFloat(getComputedStyle(e).lineHeight)+1)).toBe(true);
 for(const metadata of await card.locator('header p').all())expect(await metadata.evaluate(e=>e.clientHeight<=parseFloat(getComputedStyle(e).lineHeight)+1)).toBe(true);
 await expect(cards.filter({has:page.getByRole('heading',{name:'Short',exact:true})}).getByText('No displays yet')).toBeVisible();
 await expect(card.locator('.overview-sharing')).toHaveAttribute('data-sharing','private');
 for(const level of ['private','shared','team','public']){const badge=cards.locator('.overview-sharing[data-sharing='+level+']').first();await expect(badge).toBeVisible();expect(await badge.evaluate(e=>{const b=e.getBoundingClientRect(),p=e.parentElement!.getBoundingClientRect();return p.right-b.right<20&&p.bottom-b.bottom<24;})).toBe(true);}
 for(const control of await card.locator('.overview-card-actions a,.overview-card-actions button').all()){await control.scrollIntoViewIfNeeded();expect(await control.evaluate(e=>{const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===e||e.contains(hit);})).toBe(true);}
 const toggle=card.getByRole('button',{name:'Session details for '+longName});await toggle.focus();await expect(toggle).toBeFocused();expect(await toggle.evaluate(e=>getComputedStyle(e).outlineStyle)).not.toBe('none');await toggle.press('Enter');await expect(toggle).toHaveAttribute('aria-expanded','true');
 const details=card.getByRole('region',{name:'Session details for '+longName});await expect(details).toBeVisible();await expect(details).toBeFocused();await page.keyboard.press('Escape');await expect(toggle).toBeFocused();await toggle.press('Enter');await expect(details).toBeFocused();await page.keyboard.press('Tab');await expect(details.getByRole('link').first()).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(details.getByRole('button',{name:'Close details'})).toBeFocused();await page.keyboard.press('Tab');await expect(details.getByRole('link').first()).toBeFocused();await expect(details.getByRole('heading')).toHaveText(longName);await expect(details).toContainText('Long model metadata');await expect(details).toContainText('A long creator name');
 await expect(details.getByRole('link')).toHaveCount(8);
 expect(await card.evaluate(e=>e.getBoundingClientRect().height)).toBe(metrics.cards[0].height);
 const extra=details.getByRole('link',{name:'Seventh extra display — full destination'});await extra.focus();await extra.press('Escape');await expect(toggle).toBeFocused();await expect(details).toBeHidden();
 await info.attach('equal-card-geometry',{body:JSON.stringify(metrics,null,2),contentType:'application/json'});
 await page.screenshot({path:info.outputPath('uniform-cards.png'),fullPage:true});
 await toggle.click();await extra.click();await expect(page.locator('.viewer-shell')).toBeVisible();await expect(page).toHaveURL(new RegExp('/view/'+sessions[0].id+'/'));
});

test('details, sharing and equal cards remain usable with enlarged browser text',async({page},info)=>{
 test.setTimeout(120000);await fixture(page);await page.addStyleTag({content:'html{font-size:24px!important}'});
 const cards=page.locator('.overview-session');const sizes=await cards.evaluateAll(es=>es.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));
 expect(Math.max(...sizes.map(x=>x.h))-Math.min(...sizes.map(x=>x.h))).toBeLessThan(1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(await cards.evaluateAll(es=>es.every(e=>{const c=e.getBoundingClientRect();return [...e.querySelectorAll('.overview-card-actions a,.overview-card-actions button,.overview-sharing')].every(x=>{const r=x.getBoundingClientRect();return r.top>=c.top&&r.bottom<=c.bottom&&r.left>=c.left&&r.right<=c.right;});}))).toBe(true);
 const card=cards.filter({has:page.locator('h2',{hasText:longName})});await card.locator('.overview-details-toggle').click();const details=card.locator('.overview-card-details');await expect(details).toBeVisible();const close=details.getByRole('button',{name:'Close details'});await close.focus();await close.press('Enter');await expect(card.locator('.overview-details-toggle')).toBeFocused();
 await info.attach('enlarged-text-geometry',{body:JSON.stringify(sizes),contentType:'application/json'});
});
