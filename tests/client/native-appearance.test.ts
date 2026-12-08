import {describe,it,expect} from 'vitest';
import {opaqueBackground} from '../../src/client/native-appearance';
describe('native opaque appearance protocol',()=>{
 it('uses the painted opaque RGB colour',()=>{expect(opaqueBackground('rgb(249, 249, 249)')).toBe('#f9f9f9');expect(opaqueBackground('rgba(0, 0, 0, 1)')).toBe('#000000');});
 it('does not treat transparent or non-RGB content as native authority',()=>{for(const value of ['rgba(0, 0, 0, 0)','rgb(999, 1, 2)','url(https://example.com)','transparent'])expect(opaqueBackground(value)).toBeUndefined();});
});

describe('native appearance paint boundary',()=>{
 it('samples after paint, coalesces mutations, follows painted receipts and cleans up',async()=>{
  const {vi}=await import('vitest');const {installNativeAppearance}=await import('../../src/client/native-appearance');
  const callbacks=new Map<number,FrameRequestCallback>();let next=0,mutation!:()=>void,bg='rgb(249, 249, 249)';
  const root={getBoundingClientRect:()=>({width:100,height:100}),closest:()=>null,parentElement:null};
  const calls:string[]=[];const events=new Map<string,()=>void>();const add=(name:string,fn:()=>void)=>events.set(name,fn),remove=(name:string)=>events.delete(name);
  const bridge={onmessage:null as any,postMessage(data:string){const r=JSON.parse(data);calls.push(r.payload.background);queueMicrotask(()=>this.onmessage?.({data:JSON.stringify({id:r.id,result:{applied:true}})}));}};
  const w:any={KanvasNative:bridge,addEventListener:add,removeEventListener:remove};w.top=w;
  vi.stubGlobal('window',w);vi.stubGlobal('document',{documentElement:{},body:root,querySelectorAll:(selector:string)=>selector==='.viewer-shell'?[]:[root],addEventListener:add,removeEventListener:remove});
  vi.stubGlobal('getComputedStyle',()=>({backgroundColor:bg}));vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:add,removeEventListener:remove}));
  let disconnected=false;vi.stubGlobal('MutationObserver',class{constructor(fn:()=>void){mutation=fn;}observe(){}disconnect(){disconnected=true;}});
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{callbacks.set(++next,fn);return next;});vi.stubGlobal('cancelAnimationFrame',(id:number)=>callbacks.delete(id));
  const frame=()=>{const pending=[...callbacks.values()];callbacks.clear();for(const fn of pending)fn(0);};
  let stop:()=>void=()=>{};
  try{stop=installNativeAppearance();frame();expect(calls).toEqual([]);bg='rgb(21, 21, 21)';frame();await Promise.resolve();expect(calls).toEqual(['#151515']);
   mutation();mutation();expect(callbacks.size).toBe(1);frame();frame();expect(calls).toEqual(['#151515']);
   bg='rgb(255, 255, 255)';events.get('kanvas:painted')!();frame();frame();await Promise.resolve();expect(calls).toEqual(['#151515','#ffffff']);
   mutation();frame();stop();frame();expect(calls).toHaveLength(2);expect(disconnected).toBe(true);expect(callbacks.size).toBe(0);expect(events.size).toBe(0);
  }finally{stop();vi.unstubAllGlobals();}
 });
});
