import {test,expect,register,createSession,createDisplay,openViewer,publishPrepared,waitForDisplay,sessionDetail,sessionApi} from './support';
import {samples} from '../../src/shared/template-examples';
import {STYLE_PRESETS} from '../../src/shared/styles';

test('visual pickers and display defaults work on desktop, phone and TV viewport',async({page},info)=>{
 await register(page);const s=await createSession(page,'Visual preferences'),d=await createDisplay(page,s,'Settings'),viewer=await openViewer(page,s,d.id);
 const show=async(view:any)=>{await publishPrepared(page,s,[d.id],view);await waitForDisplay(page,s,d.id,x=>x.appliedRevision===x.revision&&x.revision>0);};
 const settings=async(dimension:string)=>show({version:1,template:'settings',data:{dimension}});
 const form=viewer.locator('.viewer-candidate .surface-settings');
 const set=async(config:Record<string,unknown>)=>{const before=(await sessionDetail(page,s)).session;expect((await sessionApi(page,'/api/sessions/'+s+'/config','PATCH',{expectedRevision:before.configRevision,config})).status).toBe(200);};
 const checkLayout=async()=>expect(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await settings('style');await expect(form.locator('.visual-color button')).toHaveCount(17);await expect(form.locator('input[type=radio]')).toHaveCount(0);
 await expect(form.getByText('Changes save immediately.',{exact:true})).toHaveCount(0);await expect(form.getByText('Apply to',{exact:true})).toHaveCount(0);
 const ink=await form.locator('.visual-color button').evaluateAll(nodes=>nodes.map(n=>{const s=getComputedStyle(n);return {color:s.color,bg:s.backgroundColor,height:n.getBoundingClientRect().height};}));
 const luminance=(rgb:string)=>{const c=rgb.match(/[\d.]+/g)!.slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
 for(const tile of ink){const a=luminance(tile.color),b=luminance(tile.bg);expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toBeGreaterThanOrEqual(4.5);expect(tile.height).toBeGreaterThanOrEqual(85);}
 await form.getByRole('button',{name:'Forest',exact:true}).click();await expect.poll(async()=>(await sessionDetail(page,s)).session.config.accent).toBe(STYLE_PRESETS.find(x=>x.id==='forest')!.accent);await expect(form.getByRole('button',{name:'Forest',exact:true})).toHaveAttribute('aria-pressed','true');
 await checkLayout();await viewer.screenshot({path:info.outputPath('color.png')});await form.getByRole('button',{name:'Custom',exact:true}).scrollIntoViewIfNeeded();await expect(form.getByRole('button',{name:'Custom',exact:true})).toBeInViewport();await viewer.screenshot({path:info.outputPath('color-lower.png')});
 await settings('accent');await expect(form.locator('.visual-color button')).toHaveCount(17);expect((await form.locator('input[type=color]').boundingBox())!.height).toBeGreaterThanOrEqual(70);await form.locator('input[type=color]').scrollIntoViewIfNeeded();await expect(form.locator('input[type=color]')).toBeInViewport();await viewer.screenshot({path:info.outputPath('custom-color.png')});
 await set({accent:'#123456'});await expect(form.getByRole('button',{name:'Custom',exact:true})).toHaveAttribute('aria-pressed','true');
 await settings('theme');await expect(form.locator('.visual-theme button')).toHaveCount(3);
 await viewer.emulateMedia({colorScheme:'light'});await expect(form.locator('[data-option=system]')).toHaveCSS('background-color','rgb(250, 250, 250)');
 await viewer.emulateMedia({colorScheme:'dark'});await expect(form.locator('[data-option=system]')).toHaveCSS('background-color','rgb(23, 23, 23)');
 await form.getByRole('button',{name:'Light',exact:true}).click();await expect.poll(async()=>(await sessionDetail(page,s)).session.config.theme).toBe('light');await checkLayout();await viewer.screenshot({path:info.outputPath('theme.png')});
 for(const key of ['showTitle','showCaption','showControls']){await settings(key);await form.getByRole('button',{name:key==='showTitle'?'Off':'On',exact:true}).click();await expect.poll(async()=>(await sessionDetail(page,s)).session.config[key as 'showTitle']).toBe(key!=='showTitle');}
 // Preserve the other focused settings, now with border-selection buttons.
 for(const dimension of ['textSize','numberLocale','unitSystem','dateFormat','timeFormat','timeZone','readingFontSize','readingWpm','readingZoom']){await settings(dimension);await expect(form).toBeVisible();await expect(form.locator('input[type=radio]')).toHaveCount(0);await checkLayout();}
 await viewer.setViewportSize({width:1920,height:1080});await settings('style');await checkLayout();await viewer.screenshot({path:info.outputPath('tv-color.png')});await settings('theme');await checkLayout();await viewer.screenshot({path:info.outputPath('tv-theme.png')});
});

test('rendered template titles and utility captions inherit live and explicit false remains authoritative',async({page},info)=>{
 test.setTimeout(180000);await register(page);const s=await createSession(page,'Inherited views'),d=await createDisplay(page,s,'Content'),viewer=await openViewer(page,s,d.id);
 const set=async(flags:Record<string,boolean>)=>{const before=(await sessionDetail(page,s)).session;expect((await sessionApi(page,'/api/sessions/'+s+'/config','PATCH',{expectedRevision:before.configRevision,config:flags})).status).toBe(200);};
 const show=async(view:any)=>{await publishPrepared(page,s,[d.id],view);await waitForDisplay(page,s,d.id,x=>x.appliedRevision===x.revision&&x.revision>0);};
 for(const template of ['fact','number','table','chart','document','code','clock','countdown','settings','task-list','quote','profile','status','kpi','recipe','procedure'] as const){
  const title='Inherited '+template;const view={...samples[template],title};delete view.showTitle;delete view.showCaption;delete view.showControls;
  await set({showTitle:true,showCaption:true,showControls:true});await show(view);const surface=viewer.locator('.viewer-candidate>.browsing-root>.render-surface');await expect(surface.locator(':scope>.view-heading h1')).toHaveText(title);await expect(surface).toHaveAttribute('data-show-caption','true');await expect(surface).toHaveAttribute('data-show-controls','true');
  await show({...view,showTitle:false,showCaption:false,showControls:false});await expect(surface.locator(':scope>.view-heading')).toHaveCount(0);await expect(surface).toHaveAttribute('data-show-caption','false');await expect(surface).toHaveAttribute('data-show-controls','false');
  await set({showTitle:false,showCaption:false,showControls:false});await show({...view,showTitle:true,showCaption:true,showControls:true});await expect(surface.locator(':scope>.view-heading h1')).toHaveText(title);
 }
 await show({version:1,template:'document',title:'Retained document',data:{text:'Exact content',page:7,context:'Context'}});const surface=viewer.locator('.viewer-candidate>.browsing-root>.render-surface');await expect(surface.locator('.document-location')).toHaveCount(0);await set({showTitle:true,showCaption:true,showControls:true});await expect(surface.locator('.document-location')).toContainText('Page 7');await expect(surface.getByRole('button',{name:'More context'})).toBeVisible();
 await viewer.screenshot({path:info.outputPath('inherited-document.png')});
});
