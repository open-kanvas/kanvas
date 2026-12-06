import {afterEach,describe,expect,it} from 'vitest';
import {DEFAULT_OVERVIEW,mergeOverview,visibleOverview} from '../../src/shared/account-overview';
import {preferencesUpdateSchema} from '../../src/shared/preferences';
import {startHarness,success,type Harness} from './harness';
let h:Harness;afterEach(async()=>{await h?.close();});
describe('root overview preferences',()=>{
 it('defaults to title, first thumbnail and sharing without metadata or details',()=>{
  expect(mergeOverview()).toEqual({layout:'cards',showTitle:true,showMetadata:false,showSharing:true,showDetails:false,showThumbnail:true});
  expect(preferencesUpdateSchema.parse({overview:{showTitle:false}})).toEqual({overview:{showTitle:false}});
 });
 it('validates flags and layout, rejects empty and unknown patches',()=>{
  for(const input of [{},{expectedRevision:1},{overview:{}},{overview:{layout:'tiles'}},{overview:{showTitle:'false'}},{overview:{extra:true}},{overview:{showTitle:true},userId:'other'}])expect(preferencesUpdateSchema.safeParse(input).success).toBe(false);
  expect(preferencesUpdateSchema.parse({config:{theme:'light'},overview:{layout:'list',showThumbnail:false}})).toMatchObject({overview:{layout:'list',showThumbnail:false}});
 });
 it('supports thumbnail-only without destroying saved flags',()=>{
  const saved=mergeOverview({showMetadata:true,showDetails:true,showThumbnail:false},{layout:'thumbnails'});
  expect(visibleOverview(saved)).toEqual({layout:'thumbnails',showTitle:false,showMetadata:false,showDetails:false,showSharing:false,showThumbnail:true});
  expect(visibleOverview({...saved,layout:'cards'})).toMatchObject({showMetadata:true,showDetails:true,showThumbnail:false});
 });
 it('persists partial flags, projects root data, preserves config and other accounts, enforces CAS',async()=>{
  h=await startHarness();const owner=await h.account(),other=await h.account(),p={userId:owner.user!.id};
  const call=(operation:string,args:unknown={})=>h.runtime.service.execute(operation,args,p) as Promise<any>;
  const first=await call('kanvas.preferences.read');expect(first.overview).toEqual(DEFAULT_OVERVIEW);
  const changed=await call('kanvas.preferences.update',{expectedRevision:first.revision,overview:{layout:'list',showMetadata:true,showTitle:false,showSharing:false,showDetails:true,showThumbnail:false}});
  expect(changed.config).toEqual(first.config);expect(changed.appearanceOverrides).toEqual({});
  const next=await call('kanvas.preferences.update',{expectedRevision:changed.revision,overview:{showTitle:true}});
  expect(next.overview).toEqual({...changed.overview,showTitle:true});
  await expect(call('kanvas.preferences.update',{expectedRevision:changed.revision,overview:{layout:'cards'}})).rejects.toMatchObject({code:'REVISION_CONFLICT'});
  const root=success(await owner.request<any>('GET','/api/start'));expect(root.overview).toEqual(next.overview);
  const browserRead=success(await owner.request<any>('GET','/api/preferences'));expect(browserRead.overview).toEqual(next.overview);
  const browserWrite=success(await owner.request<any>('PATCH','/api/preferences',{expectedRevision:browserRead.revision,overview:{showTitle:true}}));expect(browserWrite.overview).toEqual(next.overview);
  const foreign=success(await other.request<any>('GET','/api/start'));expect(foreign.overview).toEqual(DEFAULT_OVERVIEW);
  const configured=await call('kanvas.preferences.update',{config:{theme:'light'}});expect(configured.overview).toEqual(next.overview);
  const retained=await h.runtime.service.store.get<any>('preferences',p.userId);expect(retained.overview).toEqual(next.overview);
 });
 it('rejects selected-session and read-only agent mutations without widening authority',async()=>{
  h=await startHarness();const owner=await h.account(),s=await owner.session(),p={userId:owner.user!.id};
  await expect(h.runtime.service.execute('kanvas.preferences.update',{overview:{showMetadata:true}},{...p,scopedSessionId:s.id})).rejects.toBeDefined();
  const readOnlyId='overview-read-only-test';await h.runtime.service.store.put('token',{id:readOnlyId,userId:p.userId,scopes:['read'],expiresAt:Date.now()+60000});
  await expect(h.runtime.service.execute('kanvas.preferences.update',{overview:{showMetadata:true}},{...p,tokenId:readOnlyId})).rejects.toMatchObject({code:'FORBIDDEN'});
  const tokenId='overview-selected-session-test';await h.runtime.service.store.put('token',{id:tokenId,userId:p.userId,sessionIds:[s.id],scopes:['read','publish'],expiresAt:Date.now()+60000});
  await expect(h.runtime.service.experience.preferences({...p,tokenId},{overview:{showMetadata:true}})).rejects.toMatchObject({code:'FORBIDDEN'});
  const activeId='overview-revocation-test';await h.runtime.service.store.put('token',{id:activeId,userId:p.userId,scopes:['read','publish'],expiresAt:Date.now()+60000});
  await h.runtime.service.experience.preferences({...p,tokenId:activeId},{overview:{showMetadata:true}});
  await h.runtime.service.store.put('token',{id:activeId,userId:p.userId,scopes:['read','publish'],expiresAt:Date.now()+60000,revoked:true});
  await expect(h.runtime.service.experience.preferences({...p,tokenId:activeId},{overview:{showMetadata:false}})).rejects.toMatchObject({code:'UNAUTHORIZED'});
  expect((await h.runtime.service.experience.preferences(p)).overview).toEqual({...DEFAULT_OVERVIEW,showMetadata:true});
 });
});
