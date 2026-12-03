import type { Page } from '@playwright/test';
import type { ViewSpec } from '../../src/shared/types';
import { createDisplay, createSession, expect, openViewer, publishPrepared, register, sessionDetail, test, waitForDisplay } from './support';

const items = Array.from({ length: 40 }, (_, index) => ({ id: `item-${index + 1}`, title: `Item ${index + 1}`, checked: false }));
const checklist = (content: Array<{ id: string; title: string; checked?: boolean; detail?: string }> = items, options: Partial<ViewSpec> = {}): ViewSpec => ({ version: 1, template: 'checklist', data: { items: content }, ...options });
async function setup(page: Page) {
  await register(page);
  const sessionId = await createSession(page, 'Synthetic compact checklist'), display = await createDisplay(page, sessionId, 'Checklist acceptance');
  const viewer = await openViewer(page, sessionId, display.id);
  return { sessionId, display, viewer };
}
async function show(page: Page, viewer: Page, sessionId: string, displayId: string, view: ViewSpec) {
  const before = (await sessionDetail(page, sessionId)).displays.find(display => display.id === displayId)!.revision;
  await publishPrepared(page, sessionId, [displayId], view);
  const current = await waitForDisplay(page, sessionId, displayId, display => display.revision > before && display.appliedRevision === display.revision);
  await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision', String(current.revision));
  await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-render-status', 'ready');
  await viewer.evaluate(() => document.fonts.ready.then(() => undefined));
  for(const close of await viewer.getByRole('button',{name:'Dismiss notification',exact:true}).all())await close.click();
}

const list=(viewer:Page)=>viewer.locator('.viewer-candidate .checklist');
test('forty rows stay in source order with always-visible checkboxes across responsive sizes',async({page},info)=>{
 const {sessionId,display,viewer}=await setup(page);await show(page,viewer,sessionId,display.id,checklist());const root=list(viewer);
 await expect(root.locator('tbody tr')).toHaveCount(40);expect(await root.locator('.task-item > strong, .task-detail-toggle > strong').allTextContents()).toEqual(items.map(i=>i.title));
 await expect(root.locator('tbody .task-check')).toHaveCount(40);expect(await viewer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await viewer.screenshot({path:info.outputPath('canonical-checklist.png')});
 for(const size of [{width:390,height:844},{width:1440,height:900}]){await viewer.setViewportSize(size);expect(await root.locator('.task-item > strong, .task-detail-toggle > strong').allTextContents()).toEqual(items.map(i=>i.title));expect(await viewer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);}
});
test('long titles and highlighted details stay exact while optional columns can be hidden',async({page},info)=>{
 const {sessionId,display,viewer}=await setup(page);const title='Review the complete release notes and verify every acceptance criterion before approving the next step.';const detail='Exact supplied detail.\nSecond line with an_identifier_'+ 'x'.repeat(100);
 await show(page,viewer,sessionId,display.id,{version:1,template:'checklist',data:{highlight:'item-1',showNumber:false,showReference:false,showStatus:false,showTags:false,columns:[{key:'owner',label:'Owner'},{key:'empty',label:'Empty'}],items:items.map((i,n)=>({...i,...(n===0?{title,detail,status:'Review',tags:['test'],fields:{owner:'Anna'}}:{})}))}});
 const root=list(viewer);expect(await root.locator('.task-item > strong, .task-detail-toggle > strong').first().textContent()).toBe(title);await expect(root.locator('.task-detail')).toContainText('Exact supplied detail.');await expect(root.locator('thead')).toContainText('Owner');await expect(root.locator('.task-field').first()).toBeVisible();await expect(root.locator('.task-field').first()).toHaveText('Anna');await expect(root.locator('thead')).not.toContainText('Empty');await expect(root.locator('thead')).not.toContainText('Status');await expect(root.locator('thead')).not.toContainText('Tags');await expect(root.locator('tbody .task-check')).toHaveCount(40);expect(await viewer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await viewer.screenshot({path:info.outputPath('canonical-detail-columns.png')});
});
