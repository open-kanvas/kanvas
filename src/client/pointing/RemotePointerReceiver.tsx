import {useEffect,useState,type RefObject} from 'react';
import type {DisplayRecord,SessionEvent} from '../../shared/types';
import {REMOTE_SCROLL_SELECTOR,type RemotePointer} from '../../shared/remote-pointer';
import {api,displayPath} from '../api';
import {anchorAt,describeTarget} from './anchors';
import './remote-pointer.css';
/** Resolve on the actual target renderer, never the phone miniature. No synthetic input. */
export function RemotePointerReceiver({shell,display,sessionId,ready,receiverId}:{shell:RefObject<HTMLDivElement|null>;display:DisplayRecord;sessionId:string;ready:boolean;receiverId:string}){
 const [cursors,setCursors]=useState<RemotePointer[]>([]);
 const stage=()=>[...(shell.current?.querySelectorAll<HTMLElement>('.viewer-candidate')??[])].find(el=>getComputedStyle(el).visibility!=='hidden'&&!el.closest('[aria-hidden="true"]'));
 useEffect(()=>{setCursors([]);if(!ready)return;const geometryAbort=new AbortController();
 const geometry=()=>{const root=stage(),id=receiverId;if(!root||!id||geometryAbort.signal.aborted)return;const r=root.getBoundingClientRect(),surface=root.querySelector<HTMLElement>('.render-surface');if(!surface)return;void api(displayPath(sessionId,display.id)+'/remote-pointer/geometry/'+id,{method:'POST',signal:geometryAbort.signal,body:{revision:display.revision,width:r.width,height:r.height,scale:parseFloat(getComputedStyle(surface).zoom)||1,scroll:[...root.querySelectorAll<HTMLElement>(REMOTE_SCROLL_SELECTOR)].slice(0,128).map((el,index)=>({index,top:Math.max(0,el.scrollTop),left:Math.max(0,el.scrollLeft)}))}}).catch(()=>{});};const geometryTimer=setInterval(geometry,800);geometry();const retire=()=>{geometryAbort.abort();clearInterval(geometryTimer);};window.addEventListener('pagehide',retire);window.addEventListener('kanvas:pointer-receiver-retired',retire);

 const receive=(event:Event)=>{const e=(event as CustomEvent<SessionEvent>).detail;if(e.sessionId!==sessionId||e.displayId!==display.id)return;const m=e.data as RemotePointer;if(!m||m.revision!==display.revision)return;const root=stage();if(!root)return;
 if(m.action==='hide'){setCursors(old=>old.filter(c=>c.id!==m.id));return;}
 setCursors(old=>[...old.filter(c=>c.id!==m.id).slice(-15),{...m,receivedAt:Date.now()}]);
 if(m.requestId){const r=root.getBoundingClientRect(),x=r.left+r.width*m.x,y=r.top+r.height*m.y,hit=document.elementFromPoint(x,y);if(!hit||!root.contains(hit))return;
 const anchor=anchorAt(root,display.view!,x,y,12)??{kind:'point' as const,x:m.x,y:m.y};
 void api(displayPath(sessionId,display.id)+'/remote-pointer/'+encodeURIComponent(m.requestId),{method:'POST',body:{receiverId:m.receiverId,revision:display.revision,anchor,target:describeTarget(root,x,y,anchor)}}).catch(()=>{/* Never retry stale commits onto a new view. */});
 }};
 const clear=()=>setCursors([]);window.addEventListener('kanvas:remote-pointer',receive);window.addEventListener('offline',clear);
 const change=(e:Event)=>{if((e as CustomEvent).detail?.sessionId===sessionId)clear();};window.addEventListener('kanvas:session-change',change);
 const timer=setInterval(()=>setCursors(old=>old.filter(c=>Date.now()-c.receivedAt<2500)),250);
 return()=>{retire();window.removeEventListener('pagehide',retire);window.removeEventListener('kanvas:pointer-receiver-retired',retire);clearInterval(timer);window.removeEventListener('kanvas:remote-pointer',receive);window.removeEventListener('offline',clear);window.removeEventListener('kanvas:session-change',change);};
 },[sessionId,display.id,display.revision,ready,shell,receiverId]);
 const rect=stage()?.getBoundingClientRect();
 return <div className="remote-cursors" aria-hidden="true">{ready&&rect&&cursors.map(c=><span key={c.id} data-remote-cursor={c.id} data-x={c.x} data-y={c.y} style={{left:rect.left+rect.width*c.x,top:rect.top+rect.height*c.y,borderColor:c.color,backgroundColor:c.color}}/>)}</div>;
}
