import { VisibleOptions } from '../VisibleOptions';
import { FormattedTime } from './Regional';
import {useNavigation} from './Navigation';
import { ReadingSettings } from '../ReadingSettings';
import { RegionalSettings } from '../RegionalSettings';
import { useMediaResource } from './readiness';
import { useEffect, useId, useRef, useState } from 'react';
import { Renderer, type RendererProps } from './Renderer';
import { api, displayPath, requestId, sessionPath } from '../api';
import { type ViewSpec, type SessionConfig } from '../../shared/types';
import { STYLE_PRESETS } from '../../shared/styles';
import { mergeConfig } from '../../shared/preferences';
import { useTask,useAuth } from '../hooks';
import { ErrorNotice, Field } from '../components/ui';

interface Card {displayId:string;displayName:string;displayRevision:number;revision:number;title?:string;template:string;createdAt:string;current:boolean;preview:string;image?:string;width:number;height:number}
export function RetainedPreview({card,props,maxHeight,previewPath}:{card:Card;props:RendererProps;maxHeight:number;previewPath?:string}){
  const frame=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false),[width,setWidth]=useState(240);
  const [result,setResult]=useState<{view:ViewSpec|null;config:SessionConfig}|null>(null);
  useEffect(()=>{const element=frame.current;if(!element)return;const intersection=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);intersection.disconnect();}},{rootMargin:'100px'});intersection.observe(element);const resize=new ResizeObserver(()=>setWidth(element.clientWidth));resize.observe(element);setWidth(element.clientWidth);return()=>{intersection.disconnect();resize.disconnect();};},[]);
  useEffect(()=>{if(!visible||!props.sessionId||!props.displayId)return;const controller=new AbortController();const query=new URLSearchParams({sourceDisplayId:card.displayId,revision:String(card.revision)});void api<{view:ViewSpec|null;config:SessionConfig}>(previewPath??`${displayPath(props.sessionId,props.displayId)}/overview/preview?${query}`,{signal:controller.signal}).then(setResult).catch(()=>{});return()=>controller.abort();},[visible,props.sessionId,props.displayId,card.displayId,card.revision,previewPath]);
  const sourceWidth=Math.max(320,card.width),sourceHeight=Math.max(240,card.height);
  const height=Math.max(90,Math.min(maxHeight,width*sourceHeight/sourceWidth)),scale=Math.min(width/sourceWidth,height/sourceHeight);
  return <div ref={frame} className="retained-preview" style={{height}} aria-hidden="true" inert>{result?.view?<div style={{width:sourceWidth,height:sourceHeight,left:(width-sourceWidth*scale)/2,top:(height-sourceHeight*scale)/2,transform:`scale(${scale})`}}><Renderer view={result.view} config={result.config} preview editable={false} actionable={false}/></div>:<p>{card.preview}</p>}</div>;
}
export function SessionOverview(props:RendererProps){return <RetainedOverview {...props}/>;}
function RetainedOverview(props:RendererProps){
  const [cards,setCards]=useState<Card[]>([]),[page,setPage]=useState(0),[loaded,setLoaded]=useState(false),[showMetadata,setShowMetadata]=useState(props.view.data.showMetadata===true);
  const navigation=useNavigation(),task=useTask(),media=useMediaResource(props.preview?'ready':'pending');
  const load=async()=>{if(!props.sessionId||!props.displayId)return;const result=await api<{cards:Card[]}>(`${displayPath(props.sessionId,props.displayId)}/overview`);setCards(result.cards);setLoaded(true);};
  useEffect(()=>setShowMetadata(props.view.data.showMetadata===true),[props.revision,props.view.data.showMetadata]);
  useEffect(()=>{if(props.preview)return;void task.run(async()=>{try{await load();}catch(error){media.fail();throw error;}});const timer=setInterval(()=>void load().catch(()=>{}),8000);return()=>clearInterval(timer);},[props.sessionId,props.displayId,props.revision,props.preview]);
  useEffect(()=>{if(loaded)media.ready();},[loaded,media.ready]);
  const chronological=props.view.data.order==='newest'?[...cards].reverse():cards;
  const displayOrder=[...new Set(cards.map(c=>c.displayId))];
  const ordered=displayOrder.flatMap(id=>chronological.filter(c=>c.displayId===id));
  const pageCount=Math.max(1,Math.ceil(ordered.length/48)),pageIndex=Math.min(navigation?.state.page??page,pageCount-1),visibleCards=ordered.slice(pageIndex*48,(pageIndex+1)*48),groups=[...new Set(visibleCards.map(c=>c.displayId))];
  const changePage=(next:number)=>navigation?navigation.send({action:'page',page:next+1}):setPage(next);
  const grid=props.view.data.layout!=='list',previews=props.view.data.showPreviews!==false;
  return <div className="overview-content"><ErrorNotice message={task.error}/>{!cards.length&&<p>{props.preview?'Retained views appear here in an active session.':'No retained views yet.'}</p>}<div data-navigation-scroll>{groups.map(displayId=><section key={displayId} className="retained-overview-group"><h2>{visibleCards.find(c=>c.displayId===displayId)?.displayName}</h2><div data-density={cards.length>24?'dense':cards.length>12?'medium':cards.length>4?'normal':'few'} className={grid?'retained-overview-grid':'overview-list'}>{visibleCards.filter(c=>c.displayId===displayId).map(card=><article key={`${card.displayId}:${card.revision}`} className={card.current?'current':''}>
    {previews&&<RetainedPreview card={card} props={props} maxHeight={grid?(cards.length>24?100:cards.length>12?140:240):140}/>}
    <div className="overview-card-caption"><h3><span aria-label="View number">{ordered.indexOf(card)+1}.</span> {card.title??`View ${card.revision}`}</h3>{showMetadata&&<><span>{card.template}{card.current?' · current':''}</span><time>{<FormattedTime value={card.createdAt}/>}</time></>}</div>
    <button className="overview-open" aria-label={`Show ${card.title??`view ${card.revision}`} on ${card.displayName}`} disabled={!props.editable||task.busy} onClick={()=>void task.run(async()=>{await api(`${sessionPath(props.sessionId!)}/navigate`,{method:'POST',body:{displayIds:[card.displayId],requestId:requestId(),expectedRevisions:{[card.displayId]:card.displayRevision},revision:card.revision}});await props.onRefresh?.();await load();})}><span className="sr-only">Show this view →</span></button>
  </article>)}</div></section>)}</div>{pageCount>1&&<nav aria-label="Overview pages"><button disabled={pageIndex===0||navigation?.canNavigate===false} onClick={()=>changePage(pageIndex-1)}>Previous</button><span>Page {pageIndex+1} of {pageCount}</span><button disabled={pageIndex+1===pageCount||navigation?.canNavigate===false} onClick={()=>changePage(pageIndex+1)}>Next</button></nav>}</div>;

}
const SETTINGS_LABELS:Record<string,string>={style:'Color',showTitle:'Show titles',showCaption:'Show captions',showControls:'Show controls',theme:'Theme',accent:'Color',textSize:'Text size',readingFontSize:'Reading font size',readingWpm:'Reading speed',readingZoom:'Reading zoom',dateFormat:'Date format',timeFormat:'Time format',timeZone:'Time zone',numberLocale:'Number locale',unitSystem:'Weather units'};
export function SessionSettings(props:RendererProps){
 const colorInputId=useId();
 const [draft,setDraft]=useState(props.config),[base,setBase]=useState(props.configRevision??0),[scope,setScope]=useState('session'),[status,setStatus]=useState('');
 const [defaults,setDefaults]=useState<{revision:number;config:SessionConfig}>(),[groups,setGroups]=useState<{id:string;name:string;kind:string;role:string;revision:number;defaults:Partial<SessionConfig>}[]>([]);
 const pending=useRef<Partial<SessionConfig>>({}),[writeEpoch,setWriteEpoch]=useState(0);
 const defaultsRef=useRef<typeof defaults>(undefined),writing=useRef(false),scopeRef=useRef(scope);scopeRef.current=scope;
 const task=useTask(),dimension=String(props.view.data.dimension??'all'),show=(name:string)=>dimension==='all'||dimension===name;
 useEffect(()=>{if(scope==='session'&&!writing.current&&(props.configRevision??0)>=base){setDraft(props.config);setBase(props.configRevision??0);}},[props.config,props.configRevision,scope,base,writeEpoch]);
 useEffect(()=>{
  if(!props.editable||props.preview)return;
  let active=true;
  const refresh=async()=>{
   try {
    const [next,result]=await Promise.all([api<NonNullable<typeof defaults>>('/api/preferences'),api<{groups:typeof groups}>('/api/groups')]);
    if(!active||writing.current)return;
    const previous=defaultsRef.current;if(previous&&next.revision<previous.revision)return;defaultsRef.current=next;setDefaults(next);setGroups(result.groups.filter(g=>['owner','admin'].includes(g.role)));
    if(scopeRef.current==='account'){setDraft(next.config);setBase(next.revision);}
    else if(scopeRef.current!=='session'){const group=result.groups.find(g=>g.id===scopeRef.current);if(group){setDraft(mergeConfig(props.config!,group.defaults));setBase(group.revision);}}
    if(previous&&previous.revision!==next.revision){
      const changes=Object.entries(next.config).filter(([key,value])=>JSON.stringify(previous.config[key as keyof SessionConfig])!==JSON.stringify(value)&&(dimension==='all'||dimension===key));
      if(changes.length)setStatus('All new sessions updated: '+changes.map(([key,value])=>(SETTINGS_LABELS[key]??key)+': '+String(value)).join(', ')+(scopeRef.current==='session'?'. This session is unchanged.':''));
    }
   }catch{/* Defaults are optional; session controls remain available. */}
  };
  void refresh();const timer=setInterval(()=>void refresh(),3000);
  const changed=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.sessionId===props.sessionId&&detail.type==='config')void refresh();};
  window.addEventListener('kanvas:session-change',changed);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('kanvas:session-change',changed);};
 },[props.editable,props.preview,props.sessionId,props.config,dimension]);
 if(!draft)return <p>Session settings are available on a connected display.</p>;
 const propose=Boolean(!props.editable&&props.actionable&&props.onRespond),canChange=!props.preview&&(props.editable||propose);
 const change=(next:Partial<SessionConfig>)=>{
  if(!canChange||!props.sessionId||!props.displayId)return;
  setDraft(current=>mergeConfig(current??draft,next));setStatus(propose?'Requesting change…':'Saving…');
  pending.current={...pending.current,...next};
  if(writing.current)return;
  writing.current=true;
  void task.run(async()=>{
   let revision=base,confirmed=draft;
   try{
    const group=groups.find(g=>g.id===scope);
    do {
     while(Object.keys(pending.current).length){
      const patch=pending.current;pending.current={};
      if(propose){
       await props.onRespond!({kind:'settings.request',config:patch,expectedConfigRevision:revision,scope:'session'});
      }else{
       const result=await api<{revision?:number;configRevision?:number;config?:SessionConfig;defaults?:Partial<SessionConfig>}>(displayPath(props.sessionId!,props.displayId!)+'/settings',{method:'POST',body:{expectedRevision:revision,config:patch,scope:group?.kind??scope,...(group?{groupId:group.id}:{})}});
       revision=result.configRevision??result.revision??revision;confirmed=result.config??mergeConfig(confirmed,result.defaults??patch);setBase(revision);
       if(scope==='account'&&result.config){const saved={revision,config:result.config};defaultsRef.current=saved;setDefaults(saved);}
      }
      // A native picker/continuous input can change again while the request is
      // in flight. Paint and persist its latest value, not the first event.
      setDraft(mergeConfig(confirmed,pending.current));
     }
     await props.onRefresh?.();
    }while(Object.keys(pending.current).length);
    setStatus(propose?'Change requested from your agent.':scope==='account'?'Saved for all new sessions. This session is unchanged.':'Settings saved.');
   }catch(error){
    pending.current={};writing.current=false;setDraft(confirmed);setStatus('');void props.onRefresh?.().catch(()=>{});throw error;
   }finally{writing.current=false;setWriteEpoch(epoch=>epoch+1);}
  });
 };
 const selectScope=(next:string)=>{if(writing.current)return;setScope(next);setStatus('');const group=groups.find(g=>g.id===next);setDraft(next==='account'&&defaults?defaults.config:group?mergeConfig(props.config!,group.defaults):props.config);setBase(next==='account'?defaults?.revision??0:group?.revision??props.configRevision??0);};
 return <section className={'surface-settings'+(dimension==='all'?'':' settings-focused')}>
 <header className="surface-settings-heading">{typeof props.view.data.description==='string'&&<p>{props.view.data.description}</p>}
 {props.editable&&props.view.data.allowAccountDefaults!==false?<div className="settings-scope"><VisibleOptions label="Settings scope" hideLabel value={scope} onChange={selectScope} disabled={task.busy} options={[["session","This session"],...(defaults?[["account","All new sessions"]] as const:[]),...groups.map(g=>[g.id,`${g.kind==='team'?'Team':'Organization'}: ${g.name}`] as const)]}/></div>:!props.editable&&<p className="settings-permission">{propose?'Ask your agent, or select an option to request a change.':'View-only screen. Ask your agent to apply changes.'}</p>}</header>
 <div className="surface-settings-scroll" data-navigation-scroll><fieldset disabled={!canChange} className="settings-sections">
 {(show('style')||show('theme')||show('accent'))&&<section className="settings-section"><h3>Appearance</h3>{(show('style')||show('accent'))&&<div className="settings-color"><VisibleOptions label="Color" visual="color" defaultValue="ocean" value={STYLE_PRESETS.find(s=>s.id===draft.style&&s.accent.toLowerCase()===draft.accent.toLowerCase())?.id??'custom'} options={[...STYLE_PRESETS.map(s=>[s.id,s.name] as const),['custom','Custom']]} colors={{...Object.fromEntries(STYLE_PRESETS.map(s=>[s.id,s.accent])),custom:draft.accent}} onChange={v=>{if(v==='custom'){const input=document.getElementById(colorInputId) as HTMLInputElement|null;input?.focus();input?.click();return;}change({style:v,accent:STYLE_PRESETS.find(s=>s.id===v)!.accent});}}/><Field label="Custom color"><input id={colorInputId} type="color" value={draft.accent} onChange={e=>change({accent:e.target.value})}/></Field></div>}
 {show('theme')&&<VisibleOptions label="Theme" visual="theme" defaultValue="dark" value={draft.theme} options={[["dark","Dark"],["light","Light"],["system","Follow device"]]} onChange={v=>change({theme:v as SessionConfig['theme']})}/>}</section>}
 {(['showTitle','showCaption','showControls'] as const).filter(show).map(key=><section className="settings-section" key={key}><VisibleOptions label={SETTINGS_LABELS[key]} value={String(draft[key]??(key==='showTitle'))} defaultValue={String(key==='showTitle')} options={[["true","On"],["false","Off"]]} onChange={v=>change({[key]:v==='true'})}/></section>)}
 {['all','textSize','readingFontSize','readingWpm','readingZoom'].includes(dimension)&&<ReadingSettings value={draft} disabled={!canChange} change={change} dimension={dimension}/>}
 {['all','numberLocale','unitSystem','dateFormat','timeFormat','timeZone'].includes(dimension)&&<RegionalSettings value={draft} disabled={!canChange} change={change} dimension={dimension}/>}
 </fieldset></div><div className="surface-settings-status" role="status" aria-live="polite">{status}</div><ErrorNotice message={task.error}/>
 </section>;
}
