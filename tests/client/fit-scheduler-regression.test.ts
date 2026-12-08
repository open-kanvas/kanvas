import {it,expect,vi} from 'vitest';
import {installPaneFit,paneOverflow} from '../../src/client/renderers/split-pane-fit';
it('responsive content mutations cannot cancel every pending post-layout paint',()=>{
 const callbacks=new Map<number,FrameRequestCallback>();let next=0,mutate!:()=>void,resize!:()=>void,painted=0;
 const root:any={style:{},clientWidth:100,clientHeight:100,scrollWidth:100,scrollHeight:100,tagName:'SECTION',classList:{contains:()=>false},querySelectorAll:()=>[],getBoundingClientRect:()=>({right:100,bottom:100,left:0,top:0})};
 const doc:any={body:{firstElementChild:root},addEventListener:()=>{},removeEventListener:()=>{}};
 const f:any={contentDocument:doc,clientWidth:100,clientHeight:100,dataset:{},dispatchEvent:()=>{}};
 vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{callbacks.set(++next,fn);return next;});vi.stubGlobal('cancelAnimationFrame',(id:number)=>callbacks.delete(id));
 vi.stubGlobal('getComputedStyle',()=>({visibility:'visible',overflowX:'auto',overflowY:'auto'}));
 vi.stubGlobal('ResizeObserver',class{constructor(fn:()=>void){resize=fn;}observe(){}disconnect(){}});vi.stubGlobal('MutationObserver',class{constructor(fn:()=>void){mutate=fn;}observe(){}disconnect(){}});
 const frame=()=>{const pending=[...callbacks.values()];callbacks.clear();pending.forEach(fn=>fn(0));};let stop=()=>{};
 try{stop=installPaneFit(f,()=>{painted++;});for(let i=0;i<10;i++){frame();mutate();}expect(painted).toBeGreaterThan(0);expect(callbacks.size).toBeLessThanOrEqual(2);f.clientWidth=80;resize();expect(paneOverflow({querySelectorAll:()=>[f]} as any).pending).toBe(true);frame();frame();expect(f.dataset.fitWidth).toBe('80');stop();frame();expect(callbacks.size).toBe(0);}finally{stop();vi.unstubAllGlobals();}
});
