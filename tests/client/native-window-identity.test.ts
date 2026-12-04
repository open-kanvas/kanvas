import {afterEach,it,expect,vi} from 'vitest';
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
function environment(native=false){
 const stored=new Map<string,string>([['kanvas-window-identity','copied-tab']]);
 vi.stubGlobal('sessionStorage',{getItem:(key:string)=>stored.get(key),setItem:(key:string,value:string)=>stored.set(key,value)});
 vi.stubGlobal('location',{origin:'https://dev.kanvas.host'});
 const locks={request:vi.fn((_key:string,_options:unknown,callback:(lock:unknown)=>unknown)=>{void callback({});return Promise.resolve();})};vi.stubGlobal('navigator',{locks});
 const w:any={top:null};w.top=w;
 if(native)w.KanvasNative={onmessage:null,postMessage(data:string){const r=JSON.parse(data);queueMicrotask(()=>w.KanvasNative.onmessage({data:JSON.stringify({id:r.id,result:{version:1,platform:'phone',origin:'https://dev.kanvas.host',publicKey:'key',installationId:'stable-install',appName:'Kanvas Android',model:'Pixel 10'}})}));}};
 vi.stubGlobal('window',w);return {locks,stored};
}
it('uses native installation for one stable restart-safe window, not web tab storage',async()=>{const {locks,stored}=environment(true);const first=await import('../../src/client/window-identity');await first.initializeWindowIdentity();expect(first.viewerTabId()).toBe('native-stable-install');expect(locks.request).not.toHaveBeenCalled();expect(stored.get('kanvas-window-identity')).toBe('copied-tab');vi.resetModules();const second=await import('../../src/client/window-identity');await second.initializeWindowIdentity();expect(second.viewerTabId()).toBe(first.viewerTabId());});
it('preserves normal browser per-tab identity and origin lock',async()=>{const {locks}=environment();const module=await import('../../src/client/window-identity');await module.initializeWindowIdentity();expect(module.viewerTabId()).toBe('copied-tab');expect(locks.request.mock.calls[0][0]).toBe('kanvas-window:copied-tab');});
it('gives a duplicated ordinary browser tab a fresh independent identity',async()=>{const {locks}=environment();locks.request.mockImplementationOnce((_key,_options,callback)=>{void callback(null);return Promise.resolve();});const module=await import('../../src/client/window-identity');await module.initializeWindowIdentity();expect(module.viewerTabId()).not.toBe('copied-tab');expect(locks.request).toHaveBeenCalledTimes(2);});
