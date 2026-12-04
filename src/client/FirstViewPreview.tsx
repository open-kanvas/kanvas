import {useEffect,useRef,useState} from 'react';
import {MiniatureContext} from './renderers/Renderer';
import {Miniature} from './renderers/DisplayGrid';
import type {ViewSpec,SessionConfig} from '../shared/types';
/** Mount real renderers only in visible cards. Remote media never mounts here. */
export function FirstViewPreview({view,config,width,height}:{view:ViewSpec|null;config:SessionConfig;width:number;height:number}){
 const frame=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{const el=frame.current;if(!el)return;const observer=new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{rootMargin:'80px'});observer.observe(el);return()=>observer.disconnect();},[]);
 const remote=view&&['video','website','iframe','web'].includes(view.template);
 return <MiniatureContext.Provider value={true}><div ref={frame} className="overview-miniature" aria-label="First retained view preview" data-mounted={visible}>{!view?<div className="overview-static-preview">No content yet</div>:visible&&(remote?<div className="overview-static-preview"><strong>{view.title||view.template}</strong><span>Open display to view</span></div>:<Miniature tile={{displayId:'preview',name:'',revision:0,width,height,online:false,view,template:view?.template??null}} config={config}/>)}</div></MiniatureContext.Provider>;
}
