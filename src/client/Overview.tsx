import {FirstViewPreview} from './FirstViewPreview';
import type {ViewSpec,SessionConfig} from '../shared/types';
import {useEffect,useState,useRef} from 'react';
import {api,errorMessage} from './api';
import {Wordmark} from './icons';
import {useDevice} from './DeviceReceiver';
import './overview.css';
import {ACCOUNT_OVERVIEW_PAGE_SIZE,visibleOverview,type OverviewPreferences} from '../shared/account-overview';
interface OverviewData {overview?:OverviewPreferences;theme?:'light'|'dark'|'system';consoleUrl:string;total:number;nextOffset?:number;sessions:{id:string;name:string;createdBy?:string;agentConnections?:import("../shared/agent-context").AgentConnection[];lastActivityAt:string;sharing?:'private'|'shared'|'team'|'public';workspaceUrl:string;connectedDeviceCount:number;displayCount:number;displays:{id:string;name:string;viewerUrl:string;revision:number;width:number;height:number;config:SessionConfig;preview:ViewSpec|null}[]}[]}
export function Overview(){
  const [data,setData]=useState<OverviewData>(),[error,setError]=useState<string>(),[offset,setOffset]=useState(0),{device}=useDevice();
  useEffect(()=>{let active=true;const refresh=()=>{if(document.hidden)return;void api<OverviewData>(`/api/start?offset=${offset}`).then(d=>{if(active){setData(d);setError(undefined);}}).catch(e=>{if(active)setError(errorMessage(e));});};refresh();const timer=setInterval(refresh,30000);window.addEventListener('focus',refresh);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);};},[offset]);
  useEffect(()=>{if(!data)return;let second=0;const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent('kanvas:painted',{detail:{destination:'overview'}})));});return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};},[data,device?.id]);
  const [systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)'),update=()=>setSystemDark(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  const preferences=visibleOverview(data?.overview);
  const theme=data?.theme==='dark'||data?.theme==='system'&&systemDark?'dark':'light';
  return <main style={{zoom:device?.window?.overviewScale??1}} className={'account-overview theme-'+theme}><header><a href="/" aria-label="KANVAS overview"><Wordmark/></a></header><h1 className="overview-sr-only">Your sessions</h1>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p role="status">Loading sessions…</p>}{data&&!data.sessions.length&&<section className="overview-empty"><h2>Give your conversation a canvas.</h2><ol><li>Connect Kanvas in your agent’s connectors or integrations.</li><li>Ask your agent: “Start a session and show it here.”</li></ol><p>This window is ready whenever your agent is.</p><a className="button button-primary" href="/docs/about">Connect your agent</a></section>}<div className={"overview-sessions overview-layout-"+preferences.layout}>{data?.sessions.map(s=><SessionCard key={s.id} session={s} preferences={preferences}/>)}</div>{data&&(offset>0||data.nextOffset!==undefined)&&<nav className="overview-pagination" aria-label="Session pages"><button className="button" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-ACCOUNT_OVERVIEW_PAGE_SIZE))}>Previous</button><span>{offset+1}–{Math.min(offset+ACCOUNT_OVERVIEW_PAGE_SIZE,data.total)} of {data.total}</span><button className="button" disabled={data.nextOffset===undefined} onClick={()=>setOffset(data.nextOffset!)}>Next</button></nav>}</main>;
}


/** Fixed slots keep cards equal; full text stays available without hover. */
export function SessionCard({session:s,preferences}:{session:OverviewData['sessions'][number];preferences:OverviewPreferences}){
 const [details,setDetails]=useState(false),panel=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(details)panel.current?.focus();},[details]);
 const previews=s.displays.slice(0,1);
 const hasHeading=preferences.showTitle||preferences.showMetadata;
 const hasFooter=preferences.showDetails||preferences.showSharing;
 useEffect(()=>{if(!preferences.showDetails)setDetails(false);},[preferences.showDetails]);
 const agents=s.agentConnections?.map(c=>(c.selfReported.agent??c.inferred.clientName??'Agent')+' · '+(c.started?'started':'joined')+(c.selfReported.model?' · '+c.selfReported.model:'')+' (unverified)').join('; ');
 const activity=new Date(s.lastActivityAt).toLocaleString();
 const close=()=>{setDetails(false);requestAnimationFrame(()=>trigger.current?.focus());};
 return <section className={"overview-session"+(!preferences.showThumbnail?" overview-without-thumbnail":"")} aria-label={s.name}>
  {hasHeading&&<header inert={details}>
   {preferences.showTitle&&<h2 id={'session-title-'+s.id}><a href={s.displays[0]?.viewerUrl??s.workspaceUrl} title={s.name}>{s.name}</a></h2>}
   {preferences.showMetadata&&<><p className="overview-activity" title={activity}><time dateTime={s.lastActivityAt}>{activity}</time></p>
   <p className="overview-provenance" title={[agents,s.createdBy&&'Created by '+s.createdBy].filter(Boolean).join(' · ')}>{agents||(s.createdBy?'Created by '+s.createdBy:'No agent details')}</p>
   <p className="overview-counts">{s.connectedDeviceCount} connected {s.connectedDeviceCount===1?'device':'devices'} · {s.displayCount} {s.displayCount===1?'display':'displays'}</p></>}
  </header>}
  {preferences.showThumbnail&&<div className="overview-display-slot" inert={details}>{s.displayCount>0?<ul className="overview-displays">{previews.map(d=><li key={d.id}><a href={d.viewerUrl} title={d.name} aria-label={'Open '+d.name+' in '+s.name}><FirstViewPreview view={d.preview} config={d.config} width={d.width} height={d.height}/></a></li>)}</ul>:<a className="overview-no-display" href={s.workspaceUrl}>No displays yet<span>Open session ↗</span></a>}</div>}
  {!preferences.showTitle&&!preferences.showThumbnail&&<a className="overview-open-session" href={s.displays[0]?.viewerUrl??s.workspaceUrl} aria-label={'Open '+s.name}>Open session</a>}
  {hasFooter&&<footer className="overview-card-actions" inert={details}>{preferences.showDetails&&<button type="button" ref={trigger} className="overview-details-toggle" aria-expanded={details} aria-controls={'session-details-'+s.id} aria-label={'Session details for '+s.name} onClick={()=>setDetails(!details)}>Details</button>}{preferences.showSharing&&s.sharing&&<SharingBadge level={s.sharing}/>}</footer>}
  <div ref={panel} tabIndex={-1} hidden={!details} className="overview-card-details" id={'session-details-'+s.id} role="region" aria-label={'Session details for '+s.name} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();close();}else if(event.key==='Tab'){const links=event.currentTarget.querySelectorAll<HTMLElement>('a[href],button');const first=links[0],last=links[links.length-1];if(event.shiftKey&&(document.activeElement===first||document.activeElement===event.currentTarget)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}}}>
   <h3>{s.name}</h3><p><time dateTime={s.lastActivityAt}>{activity}</time></p>{agents&&<p>{agents}</p>}{s.createdBy&&<p>Created by {s.createdBy}</p>}
   <ul>{s.displays.map(d=><li key={d.id}><a href={d.viewerUrl}>{d.name}</a></li>)}</ul><a href={s.workspaceUrl}>Open session · all {s.displayCount} displays</a><button type="button" onClick={event=>close()}>Close details</button>
  </div>

 </section>;
}
const SHARING:Record<'private'|'shared'|'team'|'public',{label:string;title:string;shape:React.ReactNode}>={
  private:{label:'Private',title:'Only you',shape:<><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></>},
  shared:{label:'Shared',title:'Specific people or share links have access',shape:<><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5 1.2 0 2.3.3 3.2.7"/><path d="M14.5 17.5h6M17.5 14.5v6"/></>},
  team:{label:'Team',title:'A team or organization has access',shape:<><circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="9" r="3"/><path d="M2.5 19.5c.5-3 2.7-4.7 5.5-4.7s5 1.7 5.5 4.7"/><path d="M14.5 14.9c.6-.1 1.3-.1 2-.1 2.8 0 4.7 1.7 5 4.7"/></>},
  public:{label:'Public',title:'Anyone with the address can view, without signing in',shape:<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.7 2.7 3.8 5.7 3.8 9s-1.1 6.3-3.8 9c-2.7-2.7-3.8-5.7-3.8-9S9.3 5.7 12 3z"/></>},
};
/** One icon and one word: the most exposed way this session is open to others. */
function SharingBadge({level}:{level:'private'|'shared'|'team'|'public'}){const s=SHARING[level];return <p className={`overview-sharing sharing-${level}`} data-sharing={level} title={s.title}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{s.shape}</svg><span>{s.label}</span></p>;}
