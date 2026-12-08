import {describe,it,expect} from 'vitest';
import {deliveryForUpdate} from '../../src/server/publish-delivery';
import {validateView} from '../../src/shared/view-schemas';
import type {KanvasService} from '../../src/server/domain';
import type {UpdateRecord} from '../../src/shared/types';
const view=validateView({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'table',data:{columns:['Value'],rows:[{Value:'One'}]}}}))}});
const update:UpdateRecord={id:'u',sessionId:'s',requestId:'r',displayIds:['d'],revisions:{d:3},status:'applied',createdAt:new Date().toISOString()};
function fixture(observation?:Record<string,unknown>,viewers=true){const display={id:'d',name:'TV',sessionId:'s',revision:3,appliedRevision:3,view,online:true};return {store:{get:async(kind:string)=>kind==='display'?display:kind==='viewer'?observation:kind==='registered-device'?{nativeApp:{platform:'tv'}}:undefined},experience:{receiving:{viewers:async()=>viewers?[{id:'v',deviceId:'device',displayId:'d'}]:[]}}} as unknown as KanvasService;}
describe('publish split geometry hints',()=>{
 it('returns reported receiving CSS viewport on the delivery receipt without asserting fit',async()=>{const receipt=(await deliveryForUpdate(fixture({displayId:'d',width:960,height:540,observedAt:new Date().toISOString()}),update)).d;expect(receipt.status).toBe('applied');expect(receipt.paneFit?.[0]).toMatchObject({viewerId:'v',viewportSource:'reported',device:'tv'});expect(receipt.paneFit?.[0].panes[0]).toMatchObject({width:480,height:270,belowMinimum:true});expect(receipt.paneFit?.[0].note).toContain('after paint');});
 it('does not pass saved synthetic display size off as a reported viewport',async()=>{for(const observation of [undefined,{displayId:'d',width:1920,height:1080,observedAt:'2000-01-01T00:00:00Z'},{displayId:'other',width:1920,height:1080,observedAt:new Date().toISOString()}])expect((await deliveryForUpdate(fixture(observation),update)).d.paneFit?.[0]).toMatchObject({viewportSource:'device-type-fallback',viewport:{width:960,height:540}});});
 it('no browser means an explicitly unknown estimate',async()=>{expect((await deliveryForUpdate(fixture(undefined,false),update)).d.paneFit?.[0]).toMatchObject({device:'unknown',viewportSource:'device-type-fallback'});});
 it('never describes replacement content as the published revision',async()=>{expect((await deliveryForUpdate(fixture(),{...update,revisions:{d:2}})).d.paneFit).toBeUndefined();});
});
