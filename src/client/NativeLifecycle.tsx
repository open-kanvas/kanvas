import {installNativeAppearance} from './native-appearance';
import {useEffect,useRef,useState} from 'react';
import {api,authGeneration,errorMessage,requestId,type SessionDetail} from './api';
import {useAuth} from './hooks';
import {getNativeCapabilities,installTvNavigation,nativeCall,type NativeCapabilities} from './native-bridge';
import {attachNativeSession,fullNativeAccount} from './native-session';
import './native-device.css';
interface SharedItem {index:number;name?:string;mimeType?:string;size?:number;text?:string}
/** Invisible native adapter; only an actual Android share opens transient UI. */
export function NativeLifecycle(){
 useEffect(installNativeAppearance,[]);
 const auth=useAuth(),[native,setNative]=useState<NativeCapabilities>(),[items,setItems]=useState<SharedItem[]>([]),[shareError,setShareError]=useState('');
 useEffect(()=>{let alive=true,close:(()=>void)|undefined;void getNativeCapabilities().then(c=>{if(alive&&c?.platform==='tv')close=installTvNavigation();}).catch(()=>{});return()=>{alive=false;close?.();};},[]);
 useEffect(()=>{
  if(!window.KanvasNative||auth.loading)return;
  const controller=new AbortController();setNative(undefined);setItems([]);setShareError('');
  void attachNativeSession(auth,controller.signal).then(c=>{if(!controller.signal.aborted)setNative(c);}).catch(()=>{/* Normal web sign-in stays usable if a native capability is unavailable. */});
  return()=>controller.abort();
 },[auth.loading,auth.user?.id,auth.browserSessionId,auth.viewOnly,auth.nativeViewOnly,auth.captureOnly,auth.receiverDeviceId]);
 useEffect(()=>{
  if(!window.KanvasNative)return;let alive=true,busy=false;
  const check=async()=>{if(busy||document.hidden)return;busy=true;try{const result=await nativeCall<{items:SharedItem[]}>('shares');if(alive){setItems(result.items);const c=await nativeCall<NativeCapabilities>('capabilities');if(alive)setShareError(c.shareError??'');}}catch{/* Unsupported old bridge does not affect web UI. */}finally{busy=false;}};
  void check();window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);window.addEventListener('kanvas:shares',check);
  return()=>{alive=false;window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);window.removeEventListener('kanvas:shares',check);};
 },[auth.user?.id,auth.browserSessionId,native?.deviceId]);
 if(!window.KanvasNative||(!items.length&&!shareError))return null;
 return <NativeShare key={(auth.user?.id??'signed-out')+':'+(auth.browserSessionId??'')} items={items} shareError={shareError} ready={!!native&&fullNativeAccount(auth)} signedIn={fullNativeAccount(auth)} clear={()=>{setItems([]);setShareError('');}}/>;
}
function NativeShare({items,shareError,ready,signedIn,clear}:{items:SharedItem[];shareError:string;ready:boolean;signedIn:boolean;clear:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[sessions,setSessions]=useState<{id:string;name:string}[]>([]),[sessionId,setSessionId]=useState(''),[detail,setDetail]=useState<SessionDetail>(),[displayId,setDisplayId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{alive.current=false;dialog.current?.close();previous?.focus();};},[]);
 useEffect(()=>{if(!signedIn)return;const c=new AbortController();void api<{id:string;name:string}[]>('/api/sessions',{signal:c.signal}).then(value=>{if(!c.signal.aborted)setSessions(value);}).catch(e=>{if(!c.signal.aborted)setError(errorMessage(e));});return()=>c.abort();},[signedIn]);
 useEffect(()=>{setDetail(undefined);setDisplayId('');if(!sessionId)return;const c=new AbortController();void api<SessionDetail>('/api/sessions/'+encodeURIComponent(sessionId),{signal:c.signal}).then(value=>{if(!c.signal.aborted){setDetail(value);setDisplayId(value.displays[0]?.id??'');}}).catch(e=>{if(!c.signal.aborted)setError(errorMessage(e));});return()=>c.abort();},[sessionId]);
 const discard=async()=>{if(busy)return;try{await nativeCall('clear-shares');clear();}catch(e){setError(errorMessage(e));}};
 const send=async()=>{if(busy||!ready||!detail)return;setBusy(true);setError('');const generation=authGeneration();try{
  const display=detail.displays.find(d=>d.id===displayId);if(!display)throw new Error('Choose a display');
  for(const item of items){if(!alive.current||generation!==authGeneration())return;await nativeCall('share',{index:item.index,sessionId,displayId,revision:display.revision,requestId:requestId()});}
  if(!alive.current||generation!==authGeneration())return;await nativeCall('clear-shares');clear();
 }catch(e){if(alive.current)setError(errorMessage(e));}finally{if(alive.current)setBusy(false);}};
 return <dialog ref={dialog} className="native-share-dialog" aria-labelledby="native-share-title" onCancel={event=>{event.preventDefault();void discard();}}><h2 id="native-share-title">Share to a session</h2><p>Choose where to send these items. This is a content destination, not a sign-in scope.</p>{!signedIn&&<p>Sign in to your account first, then share these items again.</p>}<ul>{items.map(item=><li key={item.index}>{item.name??item.text??'Shared item'}</li>)}</ul>{signedIn&&<><label>Session<select aria-label="Session" value={sessionId} disabled={busy} onChange={e=>setSessionId(e.target.value)}><option value="">Choose a session</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Display<select aria-label="Display" value={displayId} disabled={busy} onChange={e=>setDisplayId(e.target.value)}><option value="">Choose a display</option>{detail?.displays.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><button disabled={busy||!ready||!displayId} onClick={()=>void send()}>Send to session</button></>}{(error||shareError)&&<p role="alert">{error||shareError}</p>}<button disabled={busy} onClick={()=>void discard()}>Discard and close</button></dialog>;
}
