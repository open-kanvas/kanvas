import {nativeRegistration} from './native-bridge';
import type {RemotePointerCommand} from '../shared/remote-pointer';
import {receiveLink} from './link-open';
import type {LinkCommand} from '../shared/link-open';
import {KANVAS_VERSION} from '../shared/version';
import {diagnostic,supportReference} from './frontend-diagnostics';
import { Wordmark } from './icons';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, errorMessage, viewerPath } from './api';
import { useAuth } from './hooks';
import { viewerTabId } from './window-identity';

type Device={id:string;name:string;context?:{device:string;browser:string};home?:{sessionId:string;displayId:string};window?:{id:string;name:string;version:number;overviewScale?:number}};
type Command={id:string;sessionId?:string;displayId?:string;destination?:'overview'|'viewport'|'link'|'pointer';overviewUrl?:string;viewport?:{scale:number;x?:number;y?:number;deltaX?:number;deltaY?:number}};
type Paint={sessionId:string;displayId:string;renderedRevision:number}|{destination:'overview'|'viewport'};
const Context=createContext<{device?:Device;error?:string}>({});
export const useDevice=()=>useContext(Context);
function installationId(){try{const saved=localStorage.getItem('kanvas-device-installation');if(saved&&/^[A-Za-z0-9_-]{1,128}$/.test(saved))return saved;const id=crypto.randomUUID();localStorage.setItem('kanvas-device-installation',id);return id;}catch{return crypto.randomUUID();}}
export function DeviceReceiver({children,suspended=false}:{children:ReactNode;suspended?:boolean}){
  const auth=useAuth(),[device,setDevice]=useState<Device>(),[error,setError]=useState<string>(),command=useRef<Command|undefined>(undefined),painted=useRef<Paint|undefined>(undefined);
  useEffect(()=>{
    if(suspended||window.KanvasNative&&(auth.viewOnly||auth.captureOnly||!!auth.receiverDeviceId)||auth.nativeViewOnly||!auth.user||auth.viewOnly&&!auth.receiverDeviceId||auth.captureOnly||new URLSearchParams(location.search).has('authorize'))return;
    if('serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{});
    const viewportApplied=new Set<string>(),linkReceived=new Set<string>();let clearLink:(()=>void)|undefined;
    let stopped=false,stream:EventSource|undefined,timer:ReturnType<typeof setTimeout>|undefined,registered:Device|undefined;
    const report=()=>{const p=painted.current;if(!registered||!p)return;const c=command.current,match=c&&('destination' in p?c.destination===p.destination:c.sessionId===p.sessionId&&c.displayId===p.displayId);
      void api<{recorded:boolean;reason?:string}>(`/api/devices/${registered.id}${registered.window?`/windows/${registered.window.id}`:''}/report`,{method:'POST',body:{...p,...(match?{commandId:c.id}:{})}}).then(result=>{if(match&&command.current?.id===c.id&&(result.recorded||result.reason==='STALE_COMMAND'))command.current=undefined;}).catch(()=>{});
    };
    const browsing=()=>{painted.current=undefined;};window.addEventListener('kanvas:browsing',browsing);
    const ready=(event:Event)=>{painted.current=(event as CustomEvent).detail;const p=painted.current;if(p&&!('destination' in p))diagnostic({event:'render-applied',sessionId:p.sessionId,displayId:p.displayId,revision:p.renderedRevision});report();};window.addEventListener('kanvas:painted',ready);
    let preferencesRevision:number|undefined;
    const pointerReceived=new Set<string>();
    const receive=(data:{unavailable?:boolean;command?:Command;overviewScale?:number;preferencesRevision?:number})=>{
      if(data.unavailable){stream?.close();setError('This device connection is unavailable. Sign in again to reconnect.');return;}
      const overview=document.querySelector<HTMLElement>('.account-overview');
      if(data.preferencesRevision!==undefined&&preferencesRevision!==data.preferencesRevision){preferencesRevision=data.preferencesRevision;window.dispatchEvent(new Event('kanvas:overview-refresh'));}
      if(overview&&data.overviewScale!==undefined)overview.style.zoom=String(data.overviewScale);
      if(data.command?.destination==='pointer'){
        if(auth.viewOnly||auth.captureOnly||auth.receiverDeviceId||!registered?.window)return;
        const c=data.command as RemotePointerCommand;if(pointerReceived.has(c.id))return;
        const path=(c.action==='disable'?'/view/':'/pointer/')+encodeURIComponent(c.sessionId)+'/'+encodeURIComponent(c.displayId);
        if(location.pathname!==path){location.assign(path);return;}
        if(c.action==='disable'){pointerReceived.add(c.id);void api('/api/devices/'+registered.id+'/windows/'+registered.window.id+'/report',{method:'POST',body:{destination:'pointer',commandId:c.id,status:'applied'}}).catch(()=>{});return;}
        window.dispatchEvent(new CustomEvent('kanvas:pointer-command',{detail:{command:c,deviceId:registered.id,windowId:registered.window.id}}));return;
      }
      if(data.command?.destination==='link'){
        if(auth.viewOnly||auth.captureOnly||auth.receiverDeviceId||!registered?.window)return;
        const c=data.command as LinkCommand;if(linkReceived.has(c.id))return;linkReceived.add(c.id);clearLink?.();
        clearLink=receiveLink(c,r=>{void api('/api/devices/'+registered!.id+'/windows/'+registered!.window!.id+'/report',{method:'POST',body:r}).catch(()=>{});});return;
      }
      if(data.command){clearLink?.();clearLink=undefined;}
      if(data.command?.destination==='viewport'){
        const c=data.command;if(!overview||location.pathname!=='/')return;
        command.current=c;if(viewportApplied.has(c.id)){painted.current={destination:'viewport'};report();return;}viewportApplied.add(c.id);overview.style.zoom=String(c.viewport?.scale??1);
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          const scroll=document.scrollingElement as HTMLElement|null,v=c.viewport;if(!scroll||!v)return;
          const maxX=Math.max(0,scroll.scrollWidth-window.innerWidth),maxY=Math.max(0,scroll.scrollHeight-window.innerHeight);
          scroll.scrollLeft=v.x!==undefined?v.x*maxX:scroll.scrollLeft+(v.deltaX??0)*maxX;
          scroll.scrollTop=v.y!==undefined?v.y*maxY:scroll.scrollTop+(v.deltaY??0)*maxY;
          painted.current={destination:'viewport'};report();
        }));return;
      }
      if(data.command){const c=data.command;diagnostic({event:'command',sessionId:c.sessionId,displayId:c.displayId});command.current=c;const path=c.destination==='overview'?'/':c.sessionId&&c.displayId?viewerPath(c.sessionId,c.displayId):undefined;if(!path)return;const target=new URL(path,location.href);if(location.pathname!==target.pathname||location.origin!==target.origin||location.search!==target.search){diagnostic({event:'navigation',sessionId:c.sessionId,displayId:c.displayId});location.assign(path);return;}window.dispatchEvent(new Event(c.destination==='overview'?'kanvas:overview-refresh':'kanvas:return-live'));if(c.destination!=='overview')report();}else command.current=undefined;
    };
    const commandEvent=(event:Event)=>receive((event as CustomEvent).detail);window.addEventListener('kanvas:window-command',commandEvent);
    const start=async()=>{try{const metadata=await nativeRegistration();if(stopped)return;registered=auth.receiverDeviceId?await api<Device>('/api/screens/receiver'):await api<Device>('/api/devices/register',{method:'POST',body:{...(metadata??{installationId:installationId()}),windowId:viewerTabId(),clientVersion:KANVAS_VERSION,...(location.pathname==='/'?{provisionHome:false}:{})}});if(stopped)return;setDevice(registered);setError(undefined);report();
      // A viewer carries targeted commands on its content stream. Two streams
      // per tab exhaust HTTP/1.1's six-connection origin limit.
      if(registered.window&&/^\/view\//.test(location.pathname)){window.dispatchEvent(new Event('kanvas:device-registered'));return;}
      stream=new EventSource(`/api/devices/${registered.id}${registered.window?`/windows/${registered.window.id}`:''}/events`);stream.onmessage=event=>{try{receive(JSON.parse(event.data));
      }catch{/* A malformed stream event cannot change browser location. */}};
    }catch(e){if(!stopped){setError(errorMessage(e));timer=setTimeout(()=>void start(),8000);}}};void start();
    return()=>{stopped=true;clearLink?.();stream?.close();clearTimeout(timer);window.removeEventListener('kanvas:painted',ready);window.removeEventListener('kanvas:browsing',browsing);window.removeEventListener('kanvas:window-command',commandEvent);};
  },[auth.user?.id,auth.browserSessionId,auth.viewOnly,auth.receiverDeviceId,auth.captureOnly,suspended]);
  return <Context.Provider value={{device,error}}>{children}</Context.Provider>;
}
export function LiveEntry(){
  const {device,error}=useDevice(),[failure,setFailure]=useState<string>();
  useEffect(()=>{if(!device)return;let alive=true;void api<{sessionId?:string;displayId?:string;viewerUrl?:string}>('/api/entry/open',{method:'POST',body:{deviceId:device.id}}).then(t=>{if(alive)location.replace(t.viewerUrl??viewerPath(t.sessionId!,t.displayId!));}).catch(e=>{if(alive)setFailure(errorMessage(e));});return()=>{alive=false;};},[device?.id]);
  return <main className="app-loading"><Wordmark/><h1>Opening KANVAS</h1>{failure||error?<><p role="alert">{failure??error}</p><p>Support reference: {supportReference}</p><button className="button" onClick={()=>location.reload()}>Try again</button></>:<><span className="spinner"/><p>Connecting this screen…</p></>}</main>;
}
