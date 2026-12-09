import {useState} from 'react';
import {useNavigation} from './Navigation';

/** One keyboard-accessible control for the grid, including nested leaves. */
export function PaneZoomControls({paneIds}:{paneIds:string[]}) {
  const nav=useNavigation(), [selected,setSelected]=useState('');
  if(!nav?.canNavigate||!paneIds.length)return null;
  const paneId=paneIds.includes(selected)?selected:paneIds[0];
  const scale=nav.state.paneScales?.find(p=>p.paneId===paneId)?.scale;
  const step=(direction:'in'|'out'|'reset')=>nav.send({action:'paneZoom',paneId,direction});
  const presets=[...new Set([.25,.5,.75,1,1.25,1.5,2,2.5,3,...(scale===undefined?[]:[scale])])].sort((a,b)=>a-b);
  return <details className="split-zoom-controls"><summary>Pane zoom</summary>
    <div><label>Pane <select value={paneId} onChange={e=>setSelected(e.target.value)}>{paneIds.map(id=><option key={id}>{id}</option>)}</select></label>
    <button type="button" aria-label="Zoom pane out" disabled={scale===.25} onClick={()=>step('out')}>−</button>
    <label>Scale <select value={scale??'auto'} onChange={e=>e.target.value==='auto'?step('reset'):nav.send({action:'paneZoom',paneId,scale:Number(e.target.value)})}>
      <option value="auto">Auto-fit</option>{presets.map(n=><option value={n} key={n}>{Math.round(n*100)}%</option>)}
    </select></label><button type="button" aria-label="Zoom pane in" disabled={scale===3} onClick={()=>step('in')}>+</button></div>
  </details>;
}
