export interface NativeCapabilities {version:1;platform:"phone"|"tv";origin:string;publicKey:string;deviceId:string;installationId:string;model:string;appName:string;pushConfigured:boolean;bootEnabled:boolean;bootAsked:boolean;shareError?:string}
type Bridge={postMessage:(data:string)=>void;onmessage:((event:{data:string})=>void)|null};
declare global {interface Window {KanvasNative?:Bridge}}
const pending=new Map<string,{resolve:(value:unknown)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
let installed:Bridge|undefined;
export function nativeCall<T=Record<string,unknown>>(type:string,payload:Record<string,unknown>={}):Promise<T>{
 const bridge=window.KanvasNative;if(!bridge||window.top!==window)return Promise.reject(new Error("Native app unavailable"));
 if(installed!==bridge){installed=bridge;bridge.onmessage=event=>{try{const value=JSON.parse(event.data),entry=pending.get(value.id);if(!entry)return;clearTimeout(entry.timer);pending.delete(value.id);if(typeof value.error==="string")entry.reject(new Error(value.error));else entry.resolve(value.result);}catch{/* malformed native message */}};}
 if(pending.size>=16)return Promise.reject(new Error("Wait for the current native operation"));
 const id=crypto.randomUUID();return new Promise<T>((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error("Native operation timed out; check before retrying"));},35000);pending.set(id,{resolve:value=>resolve(value as T),reject,timer});bridge.postMessage(JSON.stringify({id,type,payload}));});
}
/** Spatial focus on the overview, native scrolling inside content. Never dispatches clicks to embedded frames. */
export function installTvNavigation(){
 document.documentElement.dataset.nativeTv="true";
 const key=(event:KeyboardEvent)=>{
  if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement||event.target instanceof HTMLSelectElement)return;
  if(event.key==="Escape"||event.key==="BrowserBack"){if(document.querySelector("dialog[open]"))return;if(location.pathname!=="/"){event.preventDefault();location.assign("/");}return;}
  if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(event.key))return;
  const modal=document.querySelector<HTMLElement>("dialog[open]");
  if(location.pathname!=="/"&&!modal)return;
  const scope=modal??document;
  const candidates=Array.from(scope.querySelectorAll<HTMLElement>("a[href],button:not(:disabled),summary,input:not(:disabled),select:not(:disabled)")).filter(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&!e.closest("[inert]"));
  const current=document.activeElement as HTMLElement,rect=current?.getBoundingClientRect();
  if(!rect||!candidates.includes(current)){candidates[0]?.focus();event.preventDefault();return;}
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2,dx=event.key==="ArrowLeft"?-1:event.key==="ArrowRight"?1:0,dy=event.key==="ArrowUp"?-1:event.key==="ArrowDown"?1:0;
  const next=candidates.filter(e=>e!==current).map(e=>{const r=e.getBoundingClientRect(),ex=r.x+r.width/2-x,ey=r.y+r.height/2-y;return {e,forward:dx?ex*dx:ey*dy,side:dx?Math.abs(ey):Math.abs(ex)};}).filter(e=>e.forward>1).sort((a,b)=>(a.forward+a.side*3)-(b.forward+b.side*3))[0];
  if(next){event.preventDefault();next.e.focus();next.e.scrollIntoView({block:"nearest",inline:"nearest"});}
 };
 window.addEventListener("keydown",key);return()=>{window.removeEventListener("keydown",key);delete document.documentElement.dataset.nativeTv;};
}

let capabilities:Promise<NativeCapabilities|undefined>|undefined;
/** Identification only. Cookies and CSRF remain the sole browser authority. */
export function getNativeCapabilities():Promise<NativeCapabilities|undefined>{
 if(!window.KanvasNative||window.top!==window)return Promise.resolve(undefined);
 return capabilities??=nativeCall<NativeCapabilities>('capabilities').then(value=>{
  if(value.version!==1||value.origin!==location.origin||!['phone','tv'].includes(value.platform)||!value.publicKey||!/^[A-Za-z0-9_-]{1,100}$/.test(value.installationId)||typeof value.appName!=='string'||!value.appName.trim()||value.appName.length>80||typeof value.model!=='string'||value.model.length>100)throw new Error('Update the Kanvas app to connect native features.');
  return value;
 }).catch(error=>{capabilities=undefined;throw error;});
}
export async function nativeRegistration(){
 const value=await getNativeCapabilities();
 return value?{installationId:value.installationId,nativeApp:{name:value.appName,model:value.model,platform:value.platform}}:undefined;
}
