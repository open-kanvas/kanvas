import {afterEach,describe,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,success,denied,type Harness} from './harness';
import {DEFAULT_CONFIG,configPatchSchema} from '../../src/shared/preferences';
import {liveSurfaceOptions} from '../../src/shared/live-surface';
import {validateView} from '../../src/shared/view-schemas';
import {STYLE_PRESETS,colorInk} from '../../src/shared/styles';
import {samples} from '../../src/shared/template-examples';
let h:Harness;afterEach(async()=>{await h?.close();});
const keys=['showTitle','showCaption','showControls'] as const;
describe('display preference inheritance',()=>{
 it('has built-in defaults and preserves true, false and omitted flags across every template',()=>{
  expect(DEFAULT_CONFIG).toMatchObject({showTitle:true,showCaption:false,showControls:false});
  for(const sample of Object.values(samples)){
   const view=validateView({...sample,title:'Stored title'});delete view.showTitle;delete view.showCaption;delete view.showControls;
   expect(liveSurfaceOptions(view)).toEqual({showTitle:true,showCaption:false,showControls:false});
   expect(liveSurfaceOptions(view,undefined,{theme:'dark',accent:'#38bdf8'})).toEqual({showTitle:true,showCaption:false,showControls:false});
   for(const value of [true,false]){
    const flags={showTitle:value,showCaption:value,showControls:value};
    expect(liveSurfaceOptions(view,undefined,flags)).toEqual(flags);
    const explicit=validateView({...view,...flags});
    expect(liveSurfaceOptions(explicit,undefined,{showTitle:!value,showCaption:!value,showControls:!value})).toEqual(flags);
   }
   for(const key of keys)expect(view).not.toHaveProperty(key);
  }
  expect(liveSurfaceOptions({version:1,template:'fact',data:{text:'No title'}}).showTitle).toBe(false);
  expect(configPatchSchema.parse({showTitle:false,showCaption:true,showControls:false})).toEqual({showTitle:false,showCaption:true,showControls:false});
 });
 it('round-trips all scopes, preserves old views and false overrides, and lets unset layers inherit',async()=>{
  h=await startHarness();const owner=await h.account(),other=await h.account(),s=await owner.session(),d=await owner.display(s.id),p={userId:owner.user!.id};
  const call=(operation:string,args:unknown)=>h.runtime.service.execute(operation,args,p) as Promise<any>;
  await owner.submit(s.id,[d.id],{version:1,template:'fact',title:'Existing view',data:{text:'Exact source'}});
  const original=(await owner.detail(s.id)).displays[0].view;
  await call('kanvas.preferences.update',{config:{showTitle:false,showCaption:true,showControls:true}});
  expect((await owner.session()).config).toMatchObject({showTitle:false,showCaption:true,showControls:true});
  expect((await owner.detail(s.id)).session.config).toMatchObject({showTitle:true,showCaption:false,showControls:false});
  const org=success(await owner.request<any>('POST','/api/groups',{kind:'organization',name:'Org',requestId:randomUUID()}));
  const team=success(await owner.request<any>('POST','/api/groups',{kind:'team',name:'Team',requestId:randomUUID()}));
  await call('kanvas.settings.update',{sessionId:s.id,scope:'organization',groupId:org.id,config:{showTitle:true,showCaption:false,showControls:false}});
  await call('kanvas.settings.update',{sessionId:s.id,scope:'team',groupId:team.id,config:{showTitle:true,showCaption:true}});
  success(await owner.request('POST','/api/sessions/'+s.id+'/context',{organizationId:org.id,teamId:team.id,overrides:{}}));
  expect((await owner.detail(s.id)).session.config).toMatchObject({showTitle:false,showCaption:true,showControls:true});
  // Independent account has no personal overrides, exercising org -> team with unset controls.
  const raw=await h.runtime.service.store.get<any>('session',s.id);
  expect(await h.runtime.service.accounts.effectiveConfig(raw,other.user!.id)).toMatchObject({showTitle:true,showCaption:true,showControls:false});
  await call('kanvas.settings.update',{sessionId:s.id,config:{showTitle:true,showCaption:false,showControls:false}});
  expect((await owner.detail(s.id)).session.config).toMatchObject({showTitle:true,showCaption:false,showControls:false});
  const current=(await owner.detail(s.id)).displays[0];expect(current.view).toEqual(original);expect(current.revision).toBe(1);
  denied(await other.request('PATCH','/api/sessions/'+s.id+'/config',{config:{showTitle:false}}));
  success(await owner.request('POST','/api/sessions/'+s.id+'/context',{organizationId:org.id,teamId:team.id,overrides:{}}));
  expect((await owner.detail(s.id)).session.config).toMatchObject({showTitle:false,showCaption:true,showControls:true});
 });
 it('exposes sixteen unique flat colors with WCAG AA text contrast',()=>{
  expect(STYLE_PRESETS).toHaveLength(16);expect(new Set(STYLE_PRESETS.map(s=>s.accent)).size).toBe(16);
  const lum=(hex:string)=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
  for(const s of STYLE_PRESETS){const a=lum(s.accent),b=lum(colorInk(s.accent));expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toBeGreaterThanOrEqual(4.5);}
 });
});
