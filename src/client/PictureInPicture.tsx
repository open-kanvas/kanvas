import {useEffect,useRef,useState} from 'react';
import {api,displayPath} from './api';
import {Renderer} from './renderers/Renderer';
import type {DisplayRecord,SessionConfig} from '../shared/types';
import './picture-in-picture.css';
export interface PictureContent {settings:NonNullable<DisplayRecord['pictureInPicture']>;source:Pick<DisplayRecord,'id'|'name'|'view'|'revision'|'width'|'height'|'videoCommand'>;serverNow?:string;config:SessionConfig}
export function PictureInPicture({sessionId,host,publicContent}:{sessionId:string;host:DisplayRecord;publicContent?:PictureContent|null}){
 const [content,setContent]=useState<PictureContent|null>(null),[bounds,setBounds]=useState({width:1280,height:720}),frame=useRef<HTMLDivElement>(null);
 useEffect(()=>{const el=frame.current;if(!el)return;const resize=new ResizeObserver(()=>setBounds({width:el.clientWidth,height:el.clientHeight}));resize.observe(el);setBounds({width:el.clientWidth,height:el.clientHeight});return()=>resize.disconnect();},[]);
 useEffect(()=>{
  if(publicContent!==undefined){setContent(publicContent);return;}
  if(!host.pictureInPicture){setContent(null);return;}
  let live=true,busy=false;const abort=new AbortController();
  const load=async()=>{if(busy)return;busy=true;try{const next=await api<PictureContent|null>(displayPath(sessionId,host.id)+'/picture-in-picture',{signal:abort.signal});if(live)setContent(next);}catch{if(live)setContent(null);}finally{busy=false;}};
  const change=(event:Event)=>{if((event as CustomEvent).detail?.sessionId===sessionId)void load();};
  void load();const timer=setInterval(()=>void load(),2000);window.addEventListener('kanvas:session-change',change);
  return()=>{live=false;abort.abort();clearInterval(timer);window.removeEventListener('kanvas:session-change',change);};
 },[sessionId,host.id,host.pictureInPictureVersion,host.pictureInPicture?.sourceDisplayId,publicContent]);
 // Never execute a retained source command after detachment/replacement.
 const visible=publicContent!==undefined?content:content?.source.id===host.pictureInPicture?.sourceDisplayId?content:null;
 const s=visible?.settings,source=visible?.source;
 const ratio=source?Math.max(.05,source.width/Math.max(1,source.height)):16/9;
 const width=Math.min(bounds.width*(s?.width??.22),bounds.height*.95*ratio),height=width/ratio;
 const position=s?.position??'bottom-right',left=s?.x!==undefined?s.x*bounds.width:position.includes('left')?bounds.width*.02:position.includes('right')?bounds.width*.98-width:(bounds.width-width)/2,top=s?.y!==undefined?s.y*bounds.height:position.includes('top')?bounds.height*.02:position.includes('bottom')?bounds.height*.98-height:(bounds.height-height)/2;
 return <div ref={frame} className="picture-in-picture-layer" aria-hidden="true" inert>{source?.view&&<aside className="picture-in-picture" data-source-display={source.id} style={{width,height,left:Math.max(0,Math.min(bounds.width-width,left)),top:Math.max(0,Math.min(bounds.height-height,top))}}><div className="picture-in-picture-surface" style={{width:source.width,height:source.height,transform:'scale('+width/Math.max(1,source.width)+')'}}><Renderer key={source.id} view={source.view} config={content!.config} sessionId={sessionId} displayId={source.id} revision={source.revision} serverNow={content?.serverNow} videoCommand={publicContent===undefined&&!host.held?source.videoCommand:undefined} onVideoCommandResult={publicContent===undefined?async(commandId,result)=>{await api(displayPath(sessionId,host.id)+'/picture-in-picture/'+encodeURIComponent(source.id)+'/video-commands/'+encodeURIComponent(commandId)+'/result',{method:'POST',body:result});}:undefined} publicStreamPath={publicContent!==undefined?'/api/public/sessions/'+encodeURIComponent(sessionId)+'/displays/'+encodeURIComponent(source.id)+'/monitor-stream':displayPath(sessionId,host.id)+'/picture-in-picture/monitor-stream'} editable={false} actionable={false}/></div></aside>}</div>;
}
