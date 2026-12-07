import {test,expect} from '@playwright/test';
test('411px multilingual table retains literal text, scroll containment and safe clickable URLs',async({page})=>{
 await page.setViewportSize({width:411,height:808});await page.goto('/?table');
 const link=page.getByRole('link');await expect(link).toHaveCount(1);await expect(link).toHaveAttribute('href','https://example.invalid/path?source=table#detail');await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel','noopener');
 await expect(page.getByText('中文游戏翻译')).toBeVisible();await expect(page.getByText('<script>private</script>')).toBeVisible();await expect(page.getByText('javascript:alert(1)')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const region=page.getByRole('region',{name:'Scrollable data table'});await expect(region).toBeVisible();expect(await region.evaluate(e=>getComputedStyle(e).overflowX)).toBe('auto');
 await page.screenshot({path:process.env.KANVAS_EVIDENCE_DIR+'/table-mobile.png',fullPage:true});
});
