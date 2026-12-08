import {describe,it,expect,vi} from 'vitest';
import {mergeOverview,visibleOverview,overviewPreferencesPatchSchema} from '../../src/shared/account-overview';
import {accountOverview} from '../../src/server/account-overview';

describe('compact account overview',()=>{
 it('retires Details from validation and strips old saved flags on reads and merges',()=>{
  expect(overviewPreferencesPatchSchema.safeParse({showDetails:true}).success).toBe(false);
  const legacy={showDetails:true,showMetadata:true,showTitle:false};
  const result=mergeOverview(legacy,{layout:'list'});
  expect(result).not.toHaveProperty('showDetails');
  expect(result).toMatchObject({layout:'list',showMetadata:true,showTitle:false,showThumbnail:true});
  expect(visibleOverview({...legacy,layout:'thumbnails'})).toEqual({layout:'thumbnails',showTitle:false,showMetadata:false,showSharing:false,showThumbnail:true});
 });
 it('counts nonblank retained views on active displays and keeps access ahead of payload reads',async()=>{
  const checked=new Set<string>();
  const sessions=[{id:'s',name:'Session',updatedAt:'2026-12-06T12:00:00Z',config:{}},{id:'empty',name:'Empty',updatedAt:'2026-12-06T11:00:00Z',config:{}}];
  const displays=[{id:'d1'},{id:'d2'},{id:'archived',archivedAt:'2026-12-06'}];
  const fact={version:1,template:'fact',data:{text:'Retained'}};
  const frames=vi.fn(async(d:{id:string})=>d.id==='d1'?[{revision:1,view:null},{revision:2,view:fact},{revision:3,view:fact}]:[{revision:0,view:fact}]);
  const target=vi.fn(async()=>({entry:{view:fact}}));
  const service={
   publicUrl:'https://example.test',fullAccount:vi.fn(),sessions:async()=>sessions,access:async(_:unknown,id:string)=>{checked.add(id);},
   store:{list:async(kind:string,id:string)=>{if(kind==='display'){expect(checked.has(id)).toBe(true);return id==='s'?displays:[];}return [];},query:async(sql:string,args?:unknown[])=>{if(sql.includes('FROM account_tiers')){expect(args).toEqual(['trial']);return {rows:[{id:'trial',session_limit:10,views_per_session_limit:100}]};}return {rows:sql.includes('members')?[{n:'1'}]:[]};},get:async()=>undefined},
   agents:{creators:async()=>new Map()},history:{frames,target},
   experience:{receiving:{viewers:async(id:string)=>id==='s'?[{id:'v1',deviceId:'same'},{id:'v2',deviceId:'same'},{id:'v3'}]:[]},existingAlias:async()=>undefined,defaults:async()=>({config:{},overview:{showDetails:true}})},
  };
  const result=await accountOverview(service as any,{userId:'owner'});
  expect(result.sessions[0]).toMatchObject({displayCount:2,viewCount:3,connectedDeviceCount:2});
  expect(result.sessions[1]).toMatchObject({displayCount:0,viewCount:0,connectedDeviceCount:0});
  expect(result.overview).not.toHaveProperty('showDetails');expect(result.tier).toBe('trial');
  expect(frames).toHaveBeenCalledTimes(2);expect(target).toHaveBeenCalledTimes(2);
  expect(target).toHaveBeenNthCalledWith(1,displays[0],undefined,2);
 });
});
