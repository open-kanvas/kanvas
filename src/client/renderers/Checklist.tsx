import {useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {projectTasks,statusColor,taskCustomColumns,type ChecklistData} from '../../shared/checklist';
import './checklist.css';
import {api,displayPath,errorMessage} from '../api';
import type {TaskItem} from '../../shared/checklist';

export function Checklist({data,sessionId,displayId}:{data:ChecklistData;sessionId?:string;displayId?:string}){
 const initialExpanded=()=>Object.fromEntries((data.expanded??(data.highlight?[data.highlight]:[])).map(key=>[key,true]));
 const [expanded,setExpanded]=useState<Record<string,boolean>>(initialExpanded),[details,setDetails]=useState<Record<string,TaskItem>>({}),[error,setError]=useState('');

 // Keep locally expanded detail live across agent deltas without losing its open state.
 useEffect(()=>{let cancelled=false;setDetails({});
  if(sessionId&&displayId)for(const item of data.items){
   const key=String(item.id??item.number),open=expanded[key]??false;
   if(open&&item.id&&item.hasDetail&&!item.detail&&!item.subtasks)void api<TaskItem>(displayPath(sessionId,displayId)+'/checklist-items/'+encodeURIComponent(item.id))
    .then(full=>{if(!cancelled)setDetails(old=>({...old,[key]:full}));}).catch(e=>{if(!cancelled)setError(errorMessage(e));});
  }
  return()=>{cancelled=true;};
 },[data.items,data.checklistRevision,expanded,sessionId,displayId]);
 // Agent commands replace local disclosure overrides; unrelated row updates preserve them.
 useLayoutEffect(()=>{setExpanded(initialExpanded());},[data.checklistId,data.highlight,data.highlightSubtask,data.expansionRevision??0]);
 const toggle=(item:TaskItem)=>{const key=String(item.id??item.number),open=expanded[key]??false;setExpanded(old=>({...old,[key]:!open}));setError('');};
 const projected=useMemo(()=>projectTasks(data.items,{sort:data.sort,filter:data.filter,doneLast:data.doneLast}),[data.items,data.sort,data.filter,data.doneLast]);
 // Items ticked since the previous render get a short in-place check-off; the first render animates nothing.
 const doneBefore=useRef<Set<string>|undefined>(undefined),justDone=useMemo(()=>{const now=new Set(data.items.filter(item=>item.checked).map(item=>String(item.id??item.number))),fresh=new Set(doneBefore.current?[...now].filter(key=>!doneBefore.current!.has(key)):[]);doneBefore.current=now;return fresh;},[data.items]);
 // Cancellation belongs to the agent command, not to a detail-fetch render.
 const scrollInterrupted=useRef(false);
 useEffect(()=>{scrollInterrupted.current=false;},[data.checklistId,data.highlight,data.highlightSubtask]);
 const body=useRef<HTMLTableSectionElement>(null),positions=useRef(new Map<string,number>());
 // When the list asks for doneLast (or is re-sorted), a moved item visibly travels to its new place.
 useLayoutEffect(()=>{const root=body.current;if(!root)return;const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches,next=new Map<string,number>();
  for(const row of root.querySelectorAll<HTMLElement>('tr[data-task-id]')){const key=row.dataset.taskId!,top=row.offsetTop;next.set(key,top);const before=positions.current.get(key);
   if(!reduced&&before!==undefined&&Math.abs(before-top)>1&&typeof row.animate==='function')row.animate([{transform:`translateY(${before-top}px)`},{transform:'none'}],{duration:Math.min(900,350+Math.abs(before-top)/2),easing:'cubic-bezier(.2,.7,.2,1)'});}
  positions.current=next;
 },[projected]);
 // Reveal only for initial show or a changed highlight. Detail, resize and expansion
 // updates never acquire viewport ownership from the reader.
 useEffect(()=>{
  const row=body.current?.querySelector<HTMLElement>(`tr[data-task-id="${CSS.escape(data.highlight??'')}"]`);
  const scroll=row?.closest<HTMLElement>('.checklist-scroll');
  if(!data.highlight||!row||!scroll)return;
  let frame=0;
  const interrupt=()=>{scrollInterrupted.current=true;cancelAnimationFrame(frame);
   // Cancel an already-started native smooth scroll, including keyboard/pointer input.
   scroll.scrollTo({top:scroll.scrollTop,left:scroll.scrollLeft,behavior:'instant'});
  };
  for(const event of ['wheel','touchstart','pointerdown','keydown','kanvas-explicit-scroll'])scroll.addEventListener(event,interrupt,{passive:true});
  const reveal=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   if(scrollInterrupted.current||!row.isConnected)return;
   const box=scroll.getBoundingClientRect(),rect=row.getBoundingClientRect();
   // Sticky headings occupy viewport space. Rectangles include viewer zoom,
   // whereas scrollTop uses layout pixels.
   const scale=scroll.offsetHeight?box.height/scroll.offsetHeight:1;
   const header=scroll.querySelector('thead')?.getBoundingClientRect().height??0;
   const top=box.top+scroll.clientTop*scale+header,bottom=box.top+(scroll.clientTop+scroll.clientHeight)*scale;
   const available=bottom-top;
   if(available<=0)return;
   const delta=rect.height>available?rect.top-top:rect.top-top+(rect.height-available)/2;
   if(Math.abs(delta)>1)scroll.scrollTo({top:scroll.scrollTop+delta/scale,behavior:typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });};
  // A sorting animation can still be translating this row after disclosure commits.
  // Measure once, after it settles; a newer command or reader input cancels the reveal.
  let active=true;
  frame=requestAnimationFrame(()=>{
   const moving=row.getAnimations?.()??[];
   if(moving.length)void Promise.allSettled(moving.map(animation=>animation.finished)).then(()=>{if(active&&!scrollInterrupted.current)reveal();});
   else reveal();
  });
  return()=>{active=false;cancelAnimationFrame(frame);for(const event of ['wheel','touchstart','pointerdown','keydown','kanvas-explicit-scroll'])scroll.removeEventListener(event,interrupt);};
 },[data.checklistId,data.highlight,data.highlightSubtask]);
 const open=data.items.filter(item=>!item.checked).length,done=data.items.length-open,columns=taskCustomColumns(data.columns,data.items);
 const anyStatus=data.showStatus!==false&&data.items.some(item=>item.status),anyTags=data.showTags!==false&&data.items.some(item=>item.tags?.length);
 return <div className="checklist" data-checklist={data.checklistId}>{error&&<p role="alert">{error}</p>}
  <p className="checklist-counts"><span><b>{open}</b> open</span><span><b>{done}</b> done</span>{projected.hidden>0&&<span className="checklist-hidden">{projected.hidden} hidden by filter</span>}</p>
  <div className="checklist-scroll" data-navigation-scroll tabIndex={0}><table><thead><tr>{data.showNumber!==false&&<th className="task-number" scope="col">#</th>}{data.showReference&&<th scope="col">Reference</th>}<th scope="col" className="task-check" aria-label="Done"/><th scope="col">Item</th>{anyStatus&&<th scope="col">Status</th>}{anyTags&&<th scope="col">Tags</th>}{columns.map(column=><th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
   <tbody ref={body}>{projected.items.map(item=>{const current=item.id===data.highlight,key=String(item.id??item.number),isOpen=expanded[key]??false,full=details[key]??item,colour=statusColor(data.statusPalette,item.status,data.colors);
    return <tr key={item.id??item.number} data-task-id={item.id} data-task-number={item.number} className={`${item.checked?'is-done':''}${current?' is-current':''}${justDone.has(String(item.id??item.number))?' just-done':''}`.trim()} aria-current={current?'true':undefined}>
     {data.showNumber!==false&&<td className="task-number">{item.number}</td>}{data.showReference&&<td className="task-reference">{item.reference}</td>}
     <td className="task-check"><span className="task-box" role="img" aria-label={item.checked?'Done':'Open'}>{item.checked?'✓':''}</span></td>
     <td className="task-item">{item.hasDetail||item.detail||item.subtasks?.length?<button className="task-detail-toggle" aria-expanded={isOpen} onClick={()=>void toggle(item)}><strong>{item.title}</strong><span aria-hidden="true">{isOpen?'−':'+'}</span></button>:<strong>{item.title}</strong>}
      {item.subtaskProgress&&<small className="task-subtask-progress">{item.subtaskProgress.done}/{item.subtaskProgress.total} done</small>}{item.summary&&<p className="task-summary">{item.summary}</p>}
      {isOpen&&full.detail&&<div className="task-detail">{full.detail}</div>}
      {isOpen&&full.source&&<p className="task-source">{full.source}</p>}
      {isOpen&&full.subtasks?.length? <ul className="task-subtasks">{full.subtasks.map(sub=><li key={sub.id} className={sub.checked?'is-done':undefined} data-subtask-id={sub.id} aria-current={current&&sub.id===data.highlightSubtask?'true':undefined}>
       <span className="task-box" role="img" aria-label={sub.checked?'Done':'Open'}>{sub.checked?'✓':''}</span><div className="task-subtask-content"><div className="task-subtask-heading"><strong>{sub.title}</strong>{sub.status&&<span className="task-pill">{sub.status}</span>}</div>{sub.description&&<p>{sub.description}</p>}{sub.detail&&<p className="task-detail">{sub.detail}</p>}</div>
      </li>)}</ul>:null}</td>
     {anyStatus&&<td className="task-status">{item.status&&<span className="task-pill" style={colour?{'--pill':colour} as CSSProperties:undefined}>{item.status}</span>}</td>}
     {anyTags&&<td className="task-tags">{(item.tags??[]).map(tag=><span key={tag} className="task-tag">{tag}</span>)}</td>}
     {columns.map(column=><td key={column.key} className="task-field">{item.fields?.[column.key]??''}</td>)}
    </tr>;})}</tbody></table></div>
 </div>;
}
