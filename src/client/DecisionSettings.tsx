import {useEffect, useRef, useState} from 'react';
import {api, errorMessage} from './api';
import {Button, ErrorNotice, Field} from './components/ui';
import './needs-you.css';

type Delivery='list'|'notice'|'push';
interface Settings {
  holdSeconds:number;decisionSeconds:number;holdTimeout:'released'|'stopped';decisionTimeout:'expired'|'denied';
  agentsMayAnswer:boolean;checkinSeconds:number;checkinMiss:'paused'|'stopped'|'missed';graceSeconds:number;
  delivery:{quiet:Delivery;normal:Delivery;urgent:Delivery};quietStart:number;quietEnd:number;notificationContent:boolean;escalationAgentId?:string|null;escalationUserId?:string|null;escalationName?:string|null;expectedReportSeconds?:number|null;checkinSchedule?:{mode:'interval';seconds:number}|{mode:'checkpoints';names:string[]}|{mode:'times';times:number[]}|null;allowedAcknowledgerIds?:string[]|null;
}
interface Policy {id:string;name:string;rules:string;settings:Partial<Settings>;revision:number}
interface SettingsResponse {settings:Settings;policies:Policy[]}
const secondsFields=[['holdSeconds','Hold window'],['decisionSeconds','Decision window'],['checkinSeconds','Check-in interval'],['graceSeconds','Check-in grace']] as const;
function SettingsFields({value,change,recipients}:{value:Settings;change:(patch:Partial<Settings>)=>void;recipients:{userId:string;name:string}[]}) {
  return <>
    <div className="decision-settings-grid">{secondsFields.map(([key,label])=><Field key={key} label={label+' (seconds)'}><input type="number" required min={key==='graceSeconds'?0:1} max={key==='graceSeconds'?86400:604800} step={1} value={value[key]} onChange={e=>change({[key]:e.target.valueAsNumber})}/></Field>)}
      <Field label="Expected agent report interval (seconds, optional)"><input type="number" min={1} max={604800} step={1} value={value.expectedReportSeconds??''} onChange={e=>change({expectedReportSeconds:e.target.value?e.target.valueAsNumber:null})}/></Field>
      <Field label="Escalation agent key ID (optional)"><input maxLength={128} pattern="[A-Za-z0-9_-]+" value={value.escalationAgentId??''} onChange={e=>change({escalationAgentId:e.target.value||null})}/></Field>
      <Field label="Escalate to existing session member" hint="Owner-controlled delegation: this existing member may answer only items actually escalated to them while still selected and a session member. No session ownership. Their full-account agent can answer only these delegated items."><select value={value.escalationUserId??''} onChange={e=>change({escalationUserId:e.target.value||null})}><option value="">No person escalation</option>{value.escalationUserId&&!recipients.some(r=>r.userId===value.escalationUserId)&&<option value={value.escalationUserId}>Selected person unavailable in this session</option>}{recipients.map(r=><option key={r.userId} value={r.userId}>{r.name}</option>)}</select></Field>
      <Field label="Escalation contact name (owner reminder)"><input maxLength={80} value={value.escalationName??''} onChange={e=>change({escalationName:e.target.value||null})}/></Field>
      <Field label="Policy checkpoints (one per line; optional)"><textarea value={value.checkinSchedule?.mode==='checkpoints'?value.checkinSchedule.names.join('\n'):''} onChange={e=>change({checkinSchedule:e.target.value.trim()?{mode:'checkpoints',names:e.target.value.split('\n').map(x=>x.trim()).filter(Boolean)}:null})}/></Field>
      <Field label="Allowed agent acknowledger IDs (one per line; owner always allowed)"><textarea value={value.allowedAcknowledgerIds?.join('\n')??''} onChange={e=>change({allowedAcknowledgerIds:e.target.value.trim()?e.target.value.split('\n').map(x=>x.trim()).filter(Boolean):null})}/></Field>
      <Field label="When a hold times out"><select value={value.holdTimeout} onChange={e=>change({holdTimeout:e.target.value as Settings['holdTimeout']})}><option value="released">Release</option><option value="stopped">Stop</option></select></Field>
      <Field label="When a decision times out"><select value={value.decisionTimeout} onChange={e=>change({decisionTimeout:e.target.value as Settings['decisionTimeout']})}><option value="expired">Expire unanswered</option><option value="denied">Deny</option></select></Field>
      <Field label="When a check-in is missed"><select value={value.checkinMiss} onChange={e=>change({checkinMiss:e.target.value as Settings['checkinMiss']})}><option value="paused">Pause</option><option value="stopped">Stop</option><option value="missed">Mark missed</option></select></Field>
      <Field label="Quiet hours start (UTC, 0–23)"><input type="number" required min={0} max={23} step={1} value={value.quietStart} onChange={e=>change({quietStart:e.target.valueAsNumber})}/></Field>
      <Field label="Quiet hours end (UTC, 0–23)"><input type="number" required min={0} max={23} step={1} value={value.quietEnd} onChange={e=>change({quietEnd:e.target.valueAsNumber})}/></Field>
      {(['quiet','normal','urgent'] as const).map(level=><Field key={level} label={level[0].toUpperCase()+level.slice(1)+' delivery'}><select value={value.delivery[level]} onChange={e=>change({delivery:{...value.delivery,[level]:e.target.value as Delivery}})}><option value="list">List only</option><option value="notice">On-screen notice</option><option value="push">Push notification</option></select></Field>)}
    </div>
    <label className="check-label"><input type="checkbox" checked={value.agentsMayAnswer} onChange={e=>change({agentsMayAnswer:e.target.checked})}/>Allow eligible delegated agents to answer (never their own items; full-account owner authority is separate)</label>
    <label className="check-label"><input type="checkbox" checked={value.notificationContent} onChange={e=>change({notificationContent:e.target.checked})}/>Allow explicitly supplied title and short body on lock-screen notifications (never automatic question previews)</label>
  </>;
}
/** Account configuration is kept separate from the guidance library and from session display permissions. */
export function DecisionSettings({sessionId}:{sessionId:string}) {
  const [recipients,setRecipients]=useState<{userId:string;name:string}[]>([]);
  useEffect(()=>{const c=new AbortController();void api<{recipients:{userId:string;name:string}[]}>('/api/sessions/'+encodeURIComponent(sessionId)+'/decision-escalation-recipients',{signal:c.signal}).then(x=>setRecipients(x.recipients)).catch(()=>setRecipients([]));return()=>c.abort();},[sessionId]);
  const [data,setData]=useState<SettingsResponse>(),[draft,setDraft]=useState<Settings>(),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
  const [grantSession,setGrantSession]=useState(''),[grantKey,setGrantKey]=useState(''),[grantPolicy,setGrantPolicy]=useState(''),[grantAnswer,setGrantAnswer]=useState(false);
  const [policy,setPolicy]=useState<Policy|null>(null),[name,setName]=useState(''),[rules,setRules]=useState(''),[policySettings,setPolicySettings]=useState<Settings>(),[editing,setEditing]=useState(false);
  useEffect(()=>{const controller=new AbortController();void api<SettingsResponse>('/api/decision-settings',{signal:controller.signal}).then(result=>{if(!controller.signal.aborted){setData(result);setDraft(result.settings);setError('');}}).catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e));});return()=>controller.abort();},[retry]);
  const working=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function mutate(action:()=>Promise<unknown>,success:string){
    if(working.current)return false;working.current=true;setBusy(true);setError('');setMessage('');
    try{
      await action();
      if(!mounted.current)return true;
      setMessage(success);
      try{const result=await api<SettingsResponse>('/api/decision-settings');if(mounted.current){setData(result);setDraft(result.settings);}}
      catch(e){if(mounted.current)setError('Saved, but refresh failed. Reload before making another change. '+errorMessage(e));}
      return true;
    }catch(e){if(mounted.current)setError(errorMessage(e));return false;}
    finally{working.current=false;if(mounted.current)setBusy(false);}
  }
  function editPolicy(item?:Policy){if(!data)return;setPolicy(item??null);setName(item?.name??'');setRules(item?.rules??'');setPolicySettings({...data.settings,...item?.settings,delivery:{...data.settings.delivery,...item?.settings.delivery}});setEditing(true);setMessage('');}
  return <section className="decision-settings"><h3>Decisions, holds &amp; check-ins</h3><p>Account defaults for requests that need your attention. These are cooperative agent signals, not an execution sandbox. Your full-account agent can answer with an ordinary operation. Delegated session agents still require policy permission. Server permissions apply to every answer.</p>
    <ErrorNotice message={error}/>{!draft?error?<Button variant="secondary" onClick={()=>setRetry(value=>value+1)}>Retry loading decision settings</Button>:<p role="status">Loading decision settings…</p>:<>
      <form onSubmit={event=>{event.preventDefault();void mutate(()=>api('/api/decision-settings',{method:'PUT',body:{settings:draft}}),'Decision defaults saved.');}}><fieldset disabled={busy}><SettingsFields recipients={recipients} value={draft} change={patch=>setDraft({...draft,...patch})}/><p className="decision-settings-note">Push delivery requires notifications to be configured and enabled on the receiving device. With content disabled, notifications remain generic. Quiet hours use UTC; equal start and end disable quiet hours.</p><Button type="submit" busy={busy}>Save decision defaults</Button></fieldset></form>
      <section className="decision-policy-library"><h4>Job policies (separate from saved guidance)</h4><p>Job rules for delegated agents, stored separately from your saved guidance library. Rule text is not executed, does not grant permissions, and cannot silently approve work. Fixed settings apply only when the policy is selected.</p>
        {data?.policies.length?<ul>{data.policies.map(item=><li key={item.id}><div><strong>{item.name}</strong><p>{item.rules}</p></div><div className="needs-you-actions"><Button variant="secondary" disabled={busy} onClick={()=>editPolicy(item)}>Edit</Button><Button variant="danger" disabled={busy} onClick={()=>{if(window.confirm('Delete policy “'+item.name+'”? Existing decision items will not be changed.'))void mutate(()=>api('/api/decision-policies/'+encodeURIComponent(item.id),{method:'DELETE'}),'Policy deleted.');}}>Delete</Button></div></li>)}</ul>:<p>No saved policies.</p>}
        {!editing?<Button variant="secondary" disabled={busy} onClick={()=>editPolicy()}>Add policy</Button>:policySettings&&<form className="decision-policy-editor" onSubmit={event=>{event.preventDefault();void mutate(()=>api('/api/decision-policies',{method:'POST',body:{...(policy?{id:policy.id,expectedRevision:policy.revision}:{}),name:name.trim(),rules:rules.trim(),settings:policySettings}}),'Policy saved.').then(saved=>{if(saved)setEditing(false);});}}><fieldset disabled={busy}><h4>{policy?'Edit policy':'New policy'}</h4><Field label="Policy name"><input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Guidance rules" hint="Plain text for the agent, not executable rules or approval authority."><textarea required maxLength={8000} value={rules} onChange={e=>setRules(e.target.value)}/></Field><details><summary>Policy settings (snapshot of defaults)</summary><SettingsFields recipients={recipients} value={policySettings} change={patch=>setPolicySettings({...policySettings,...patch})}/></details><div className="needs-you-actions"><Button type="submit" disabled={!name.trim()||!rules.trim()} busy={busy}>Save policy</Button><Button variant="secondary" type="button" onClick={()=>setEditing(false)}>Cancel</Button></div></fieldset></form>}
        <details><summary>Assign policy to an existing session agent</summary><p>Only your signed-in owner device can assign answer authority. Turning answer permission off replaces the existing grant. This never grants authority outside Kanvas.</p><form onSubmit={e=>{e.preventDefault();void mutate(()=>api('/api/sessions/'+encodeURIComponent(grantSession)+'/decision-policy-grants',{method:'POST',body:{keyId:grantKey,policyId:grantPolicy,mayAnswer:grantAnswer}}),'Policy assignment saved.');}}><fieldset disabled={busy}><Field label="Session ID"><input required pattern="[A-Za-z0-9_-]+" maxLength={128} value={grantSession} onChange={e=>setGrantSession(e.target.value)}/></Field><Field label="Existing session agent key ID (not secret)"><input required pattern="[A-Za-z0-9_-]+" maxLength={128} value={grantKey} onChange={e=>setGrantKey(e.target.value)}/></Field><Field label="Assigned job policy"><select required value={grantPolicy} onChange={e=>setGrantPolicy(e.target.value)}><option value="">Select policy</option>{data?.policies.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><label className="check-label"><input type="checkbox" checked={grantAnswer} onChange={e=>setGrantAnswer(e.target.checked)}/>Explicitly permit this agent to answer other actors under this policy</label><Button type="submit" busy={busy}>Save policy assignment</Button></fieldset></form></details>
      </section>
    </>}<p role="status">{message}</p>
  </section>;
}
