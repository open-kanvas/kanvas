import {hash} from './auth.js';
import type {Store} from './store.js';
import type {DisplayRecord} from '../shared/types.js';
import type {NavigationAction,NavigationState} from '../shared/navigation.js';
import {splitLeaves} from '../shared/split-screen.js';
import {navigationLeaf} from '../shared/navigation.js';

type Display = Pick<DisplayRecord,'id'|'sessionId'|'view'|'zoomRoot'|'navigationRoot'|'revision'>;
type Overrides = Pick<NavigationState,'viewScale'|'paneScales'>;
interface ViewZoom extends Overrides {id:string; sessionId:string; viewKey:string}
const key=(...parts:unknown[])=>hash(JSON.stringify(parts));
function viewKey(d:Display){
  const root=d.zoomRoot??d.navigationRoot??d.revision;
  const identity=d.view?.template==='checklist'&&d.view.data.checklistId?['checklist',d.view.data.checklistId]:[root,d.view?.template==='presentation'?Number(d.view.data.index??0):null];
  return key(d.sessionId,d.id,...identity);
}
export async function readZoom(store:Store,d:Display,viewerId?:string){
  if(!viewerId)return {scale:1}; // Never project a window's settings onto shared/public navigation.
  const [session,view]=await Promise.all([
    store.get<{sessionScale:number}>('session-zoom',key(d.sessionId,viewerId)),
    store.get<ViewZoom>('view-zoom',key(viewKey(d),viewerId)),
  ]);
  const leaf=navigationLeaf(d.view),ids=leaf?.template==='split-screen'?splitLeaves(leaf.data).map(p=>p.id):[];
  const paneScales=view?.paneScales?.filter(p=>ids.includes(p.paneId));
  return {scale:view?.viewScale??session?.sessionScale??1,sessionScale:session?.sessionScale,viewScale:view?.viewScale,paneScales:paneScales?.length?paneScales:undefined};
}
async function saveView(store:Store,row:ViewZoom){
  if(row.viewScale!==undefined || row.paneScales?.length)await store.put('view-zoom',row);
  else await store.delete('view-zoom',row.id);
}
/** Called in the same transaction as authorization-checked navigation and its receipt. */
export async function writeZoom(store:Store,d:Display,viewerId:string|undefined,action:NavigationAction,state:NavigationState){
  if(action.action==='zoom' && action.scope==='session' && viewerId){
    const id=key(d.sessionId,viewerId);
    if(state.sessionScale===undefined)await store.delete('session-zoom',id);
    else await store.put('session-zoom',{id,sessionId:d.sessionId,sessionScale:state.sessionScale});
    return;
  }
  const clearPanes=action.action==='fit'||action.action==='reset';
  if(!clearPanes && action.action!=='zoom' && action.action!=='paneZoom')return;
  const identity=viewKey(d);
  if(viewerId){
    await saveView(store,{id:key(identity,viewerId),sessionId:d.sessionId,viewKey:identity,viewScale:state.viewScale,paneScales:state.paneScales});
  }else if(clearPanes && navigationLeaf(d.view)?.template==='split-screen'){
    // Broadcast fit/reset applies only to panes of this retained view, including disconnected receivers.
    for(const row of await store.list<ViewZoom>('view-zoom',d.sessionId))if(row.viewKey===identity && row.paneScales)await saveView(store,{...row,paneScales:undefined});
  }
}
