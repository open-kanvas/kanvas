import {describe,it,expect} from 'vitest';
import {paneOverflow} from '../../src/client/renderers/split-pane-fit';
import {paneScale,splitFitHint} from '../../src/shared/split-fit';
import {validateView} from '../../src/shared/view-schemas';
import {navigationCapabilities,navigate,initialNavigation} from '../../src/shared/navigation';
const view=validateView({version:1,template:'split-screen',data:{rows:2,columns:2,divider:'none',panes:['a','b','c','d'].map(id=>({id,view:{version:1,template:'table',data:{columns:['Value'],rows:[{Value:'One'}]}}}))}});
describe('bounded split pane fitting',()=>{
 it('fits locally but refuses unreadably small scales',()=>{expect(paneScale(480,270,600,400)).toBe(.675);expect(paneScale(480,270,480,270)).toBe(1);expect(paneScale(480,270,2000,2000)).toBe(.65);});
 it('uses CSS viewport not physical pixel resolution and warns on small TV panes',()=>{const result=splitFitHint(view,960,540,'tv')!;expect(result.viewportSource).toBe('reported');expect(result.panes[0]).toMatchObject({width:480,height:270,belowMinimum:true,minimum:{width:640,height:360}});expect(result.note).toContain('separate views or slides');});
 it('labels unknown viewport and device-type estimates rather than claiming fit',()=>{expect(splitFitHint(view,undefined,undefined,'tv')).toMatchObject({viewportSource:'device-type-fallback',viewport:{width:960,height:540}});expect(splitFitHint(view,undefined,undefined,'phone')!.viewport.width).toBe(390);expect(splitFitHint(view)!.viewportSource).toBe('device-type-fallback');});
 it('supports fit reset without changing authored pane content',()=>{expect(navigationCapabilities(view).fit).toBe(true);expect(navigate(view,{...initialNavigation(),scale:2},{action:'fit'}).scale??1).toBe(1);expect(view.data.panes).toHaveLength(4);});
 it('subtracts nested grid borders and gaps without using physical pixels',()=>{const nested=validateView({version:1,template:'split-screen',data:{columns:2,divider:{gap:6,borderWidth:1},panes:[{id:'a',view:{version:1,template:'number',data:{value:1}}},{id:'nested',rows:2,panes:[{id:'b',view:{version:1,template:'number',data:{value:2}}},{id:'c',view:{version:1,template:'number',data:{value:3}}}]}]}});expect(splitFitHint(nested,960,540,'tv')!.panes.map(p=>[p.width,p.height])).toEqual([[475,538],[475,265],[475,265]]);});
 it('keeps unpainted or old-size pane telemetry unknown',()=>{const frame={clientWidth:480,clientHeight:270,dataset:{fitMeasured:'true',fitWidth:'480',fitHeight:'270',fitOverflowX:'0',fitOverflowY:'25'}};const root={querySelectorAll:()=>[frame]} as unknown as HTMLElement;expect(paneOverflow(root)).toEqual({pending:false,maxX:0,maxY:25});frame.clientWidth=195;expect(paneOverflow(root).pending).toBe(true);frame.clientWidth=480;frame.dataset.fitMeasured='';expect(paneOverflow(root).pending).toBe(true);});
 it('does not advise or scale standalone templates',()=>{expect(splitFitHint(validateView({version:1,template:'number',data:{value:42}}),960,540,'tv')).toBeUndefined();});
});
