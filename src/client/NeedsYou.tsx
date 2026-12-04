import {useCallback, useEffect, useId, useRef, useState} from 'react';
import {api, errorMessage, requestId, sessionPath} from './api';
import {Button, ErrorNotice, Field} from './components/ui';
import './needs-you.css';

type Outcome = 'approved'|'denied'|'answered'|'stopped'|'released'|'acknowledged';
interface DecisionItem {
  id:string; sessionId:string; kind:'decision'|'hold'|'checkin'; title:string; preview?:string;
  options?:string[]; status:string; deadlineAt:number; revision:number; createdAt:number;
  answer?:string; answeredBy?:{kind:string;id:string;name?:string};
  personEscalation?:{recipientName:string;status:string;reason:string;accepted:number};
  acknowledgementCount?:number; policyName?:string; creator?:{name:string}; urgency?:'quiet'|'normal'|'urgent'; direction?:'human'|'agent'; finishedAt?:number;
  settings:{delivery:'list'|'notice'|'push'|{quiet:string;normal:string;urgent:string};deliveryMode?:'list'|'notice'|'push';graceSeconds?:number;escalationName?:string}; escalatedAt?:number;
}
interface DecisionList {items:DecisionItem[];canAnswer:boolean}
function remaining(deadline:number, now:number) {
  const seconds=Math.max(0,Math.ceil((deadline-now)/1000));
  return seconds===0?'Deadline reached · awaiting server':seconds<60?seconds+'s remaining':Math.floor(seconds/60)+'m '+seconds%60+'s remaining';
}
function delivery(item:DecisionItem){return item.settings.deliveryMode??(typeof item.settings.delivery==='string'?item.settings.delivery:'list');}
function answerDeadline(item:DecisionItem){return item.deadlineAt+(item.kind==='checkin'?(item.settings.graceSeconds??0)*1000:0);}
type Answer = (item:DecisionItem,outcome:Outcome,value?:string)=>Promise<void>;
function DecisionCard({item,now,canAnswer,busy,answer}:{item:DecisionItem;now:number;canAnswer:boolean;busy:boolean;answer:Answer}) {
  const [value,setValue]=useState('');
  const pending=item.status==='pending';
  const disabled=!canAnswer||busy||!pending||answerDeadline(item)<=now;
  return <article className="needs-you-card">
    <div className="needs-you-meta"><span>{item.kind==='checkin'?'Check-in':item.kind==='hold'?'Hold':'Decision'}</span><span>{pending?(item.kind==='checkin'&&item.deadlineAt<=now&&answerDeadline(item)>now?'Grace period · '+remaining(answerDeadline(item),now):remaining(item.deadlineAt,now)):item.status}</span>{item.escalatedAt&&<strong>{item.personEscalation?'Escalation to '+item.personEscalation.recipientName+' · '+item.personEscalation.status:'Escalation requested'}{item.settings.escalationName?' · '+item.settings.escalationName:''}</strong>}</div>
    {item.personEscalation&&<p className="needs-you-meta">{item.personEscalation.reason}. Notification is not an answer or proof of human receipt.</p>}
    <h3>{item.title}</h3>{item.creator&&<p className="needs-you-meta">Asked by {item.creator.name}{item.policyName?' · Policy: '+item.policyName:''}{item.acknowledgementCount&&item.acknowledgementCount>1?' · '+item.acknowledgementCount+' routine acknowledgements':''}</p>}{item.preview&&<p className="needs-you-preview">{item.preview}</p>}
    {pending?<>{!canAnswer?<p className="needs-you-readonly">Read only. Answer from the owner’s signed-in device; display access does not grant approval rights.</p>:<fieldset disabled={disabled} className="needs-you-answer"><legend className="sr-only">Answer {item.title}</legend>
      {item.kind==='hold'?<div className="needs-you-actions"><Button variant="danger" onClick={()=>void answer(item,'stopped')}>Stop</Button><Button variant="secondary" onClick={()=>void answer(item,'released')}>Release</Button></div>:item.kind==='checkin'?<div className="needs-you-actions">{item.direction!=='agent'&&<Button onClick={()=>void answer(item,'acknowledged')}>I’m here · acknowledge</Button>}<Button variant="danger" onClick={()=>void answer(item,'stopped')}>Stop</Button>{item.direction==='agent'&&<p>Waiting for the agent’s progress report.</p>}</div>:<>
        <div className="needs-you-actions">{item.options?.length?item.options.map((option,index)=><Button key={index} variant="secondary" onClick={()=>void answer(item,'answered',option)}>{option}</Button>):<><Button onClick={()=>void answer(item,'approved')}>Approve</Button><Button variant="danger" onClick={()=>void answer(item,'denied')}>Deny</Button></>}</div>
        {!item.options?.length&&<form onSubmit={event=>{event.preventDefault();if(value.trim())void answer(item,'answered',value.trim());}}><Field label="Your answer"><textarea value={value} maxLength={2000} onChange={event=>setValue(event.target.value)} placeholder="Or write an answer…"/></Field><Button type="submit" variant="secondary" disabled={!value.trim()}>Send answer</Button></form>}
      </>}
    </fieldset>}</>:<p className="needs-you-result">{item.answer&&<span>{item.answer} · </span>}{item.answeredBy?<>By {item.answeredBy.name||item.answeredBy.kind}</>:'Closed by the configured timeout or system'} · <time dateTime={new Date(item.finishedAt??item.createdAt).toISOString()}>{new Date(item.finishedAt??item.createdAt).toLocaleString()}</time></p>}
  </article>;
}

/** The API's canAnswer is authoritative; viewer/editor access never grants owner rights. */
export function NeedsYou({sessionId}:{sessionId:string}) {
  const [data,setData]=useState<DecisionList>({items:[],canAnswer:false});
  const [open,setOpen]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now);
  const [refresh,setRefresh]=useState(0),[message,setMessage]=useState('');
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),mutation=useRef<AbortController|null>(null),working=useRef(false);
  const heading=useId();
  const [loadError,setLoadError]=useState('');
  const close=useCallback(()=>{dialog.current?.close();setOpen(false);trigger.current?.focus();},[]);
  useEffect(()=>{
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
    async function poll(){
      try {const result=await api<DecisionList>(sessionPath(sessionId)+'/decisions',{signal:controller.signal});if(!controller.signal.aborted){if(!working.current)setData(result);setLoadError('');}}
      catch(e){if(!controller.signal.aborted){setData(previous=>({...previous,canAnswer:false}));setLoadError(errorMessage(e));}}
      finally {if(!controller.signal.aborted)timer=setTimeout(()=>void poll(),5000);}
    }
    void poll();return()=>{controller.abort();clearTimeout(timer);};
  },[sessionId,refresh]);
  useEffect(()=>{const tick=setInterval(()=>setNow(Date.now()),1000);return()=>{clearInterval(tick);mutation.current?.abort();};},[]);
  useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();},[open]);
  const answer:Answer=async(item,outcome,value)=>{
    if(working.current||!data.canAnswer||item.status!=='pending'||answerDeadline(item)<=Date.now())return;
    working.current=true;setBusy(true);setError('');setMessage('');
    const controller=new AbortController();mutation.current=controller;
    try {
      await api(sessionPath(sessionId)+'/decisions/'+encodeURIComponent(item.id)+'/answer',{method:'POST',signal:controller.signal,body:{requestId:requestId(),expectedRevision:item.revision,outcome,...(value!==undefined?{value}:{})}});
      if(!controller.signal.aborted){setData(previous=>({...previous,items:previous.items.filter(entry=>entry.id!==item.id)}));setMessage('Answer saved. Refreshing the log.');}
    } catch(e){if(!controller.signal.aborted){setError(errorMessage(e));setData(previous=>({...previous,canAnswer:false}));}}
    finally {working.current=false;if(!controller.signal.aborted){setBusy(false);setRefresh(value=>value+1);}}
  };
  const pending=data.items.filter(item=>item.status==='pending').sort((a,b)=>Number(Boolean(b.escalatedAt))-Number(Boolean(a.escalatedAt))||Number(b.urgency==='urgent'||delivery(b)==='push')-Number(a.urgency==='urgent'||delivery(a)==='push')||a.deadlineAt-b.deadlineAt);
  const log=data.items.filter(item=>item.status!=='pending').sort((a,b)=>(b.finishedAt??b.createdAt)-(a.finishedAt??a.createdAt));
  const notifying=pending.some(item=>delivery(item)!=='list');
  return <>
    <button ref={trigger} className={'needs-you-trigger'+(notifying?' needs-you-trigger-notice':'')} onClick={()=>setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-label={'Open Needs you: '+pending.length+' pending decisions'}>{notifying?'Needs you':'Decisions'}{pending.length>0&&<span>{pending.length}</span>}</button>
    <dialog ref={dialog} className="needs-you-dialog" aria-labelledby={heading} onCancel={event=>{event.preventDefault();close();}} onClose={()=>{setOpen(false);trigger.current?.focus();}} onKeyDown={event=>event.stopPropagation()}>
      <header><div><h2 id={heading}>Needs you</h2><p>{pending.length} pending · this session</p></div><Button variant="secondary" onClick={close}>Close</Button></header>
      <div className="needs-you-content"><p className="needs-you-explainer">Decisions and holds are cooperative signals to your agent, not a guarantee that external work has stopped. The current view stays in place.</p>
        <ErrorNotice message={error||loadError}/><p role="status" className="needs-you-status">{message}</p>
        <section aria-label="Pending decisions"><h3>Pending</h3>{pending.length?pending.map(item=><DecisionCard key={item.id} item={item} now={now} canAnswer={data.canAnswer} busy={busy} answer={answer}/>):<p className="needs-you-empty">Nothing needs your answer right now.</p>}</section>
        <details className="needs-you-log"><summary>Decision log ({log.length})</summary>{log.length?log.map(item=><DecisionCard key={item.id} item={item} now={now} canAnswer={false} busy={false} answer={answer}/>):<p>No completed decisions yet.</p>}</details>
      </div>
    </dialog>
  </>;
}
