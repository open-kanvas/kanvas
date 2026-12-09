import {nativeCall} from './native-bridge';
/** Only the host document's visible shell controls native chrome, never iframe contents. */
export function opaqueBackground(value:string):string|undefined {
 const match=/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(value);
 if(!match||match[4]!==undefined&&Number(match[4])!==1)return;
 const rgb=match.slice(1,4).map(Number);if(rgb.some(n=>n>255))return;
 return '#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
}
export function installNativeAppearance(){
 if(!window.KanvasNative||window.top!==window)return()=>{};
 let frame=0,paintFrame=0,stopped=false,last='';
 // Theme class mutations can expose the previous computed colour in the first frame.
 // Sample after a paint boundary, and resample on explicit painted/transition receipts.
 const sync=()=>{cancelAnimationFrame(frame);cancelAnimationFrame(paintFrame);frame=requestAnimationFrame(()=>{paintFrame=requestAnimationFrame(()=>{
  if(stopped)return;
  const visible=(e:HTMLElement)=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&!e.closest('[aria-hidden="true"]');
  const shell=Array.from(document.querySelectorAll<HTMLElement>('.viewer-shell')).find(visible);
  // Overview thumbnails must not override the account/home background.
  const page=shell??Array.from(document.querySelectorAll<HTMLElement>('.account-overview,.public-session,main')).find(visible);
  const surface=shell?Array.from(shell.querySelectorAll<HTMLElement>('.render-surface')).find(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&!e.closest('[aria-hidden="true"]')):undefined;
  let element:HTMLElement|null=surface??page??document.body,background:string|undefined;
  while(element&&!background){background=opaqueBackground(getComputedStyle(element).backgroundColor);element=element.parentElement;}
  background??=matchMedia('(prefers-color-scheme: dark)').matches?'#151515':'#f9f9f9';
  if(background===last)return;last=background;
  void nativeCall('window-appearance',{background}).catch(()=>{/* Older wrappers remain usable. */});
 });});};
 const observer=new MutationObserver(sync);observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','data-blank-mode','aria-hidden']});
 const media=matchMedia('(prefers-color-scheme: dark)');media.addEventListener('change',sync);window.addEventListener('pageshow',sync);window.addEventListener('focus',sync);window.addEventListener('kanvas:painted',sync);document.addEventListener('transitionend',sync);sync();
 return()=>{stopped=true;cancelAnimationFrame(frame);cancelAnimationFrame(paintFrame);observer.disconnect();media.removeEventListener('change',sync);window.removeEventListener('pageshow',sync);window.removeEventListener('focus',sync);window.removeEventListener('kanvas:painted',sync);document.removeEventListener('transitionend',sync);};
}
