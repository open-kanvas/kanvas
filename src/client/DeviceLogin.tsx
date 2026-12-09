import {useEffect,useState} from 'react';
import {api,confirmAuth,errorMessage,ApiError} from './api';
import {EmailRequest} from './EmailSignin';
import {Wordmark} from './icons';
import './device-login.css';
type Pending={code:string;phonetic:string[];status:string;expiresAt:string};
// A cookie-less first visit has no server-side identity to deduplicate by.
// Serialize cold starts across same-origin tabs, and share an in-flight start
// across React remounts (also on browsers without the Web Locks API).
let starting:Promise<Pending|undefined>|undefined;
function initialize(){
 const recover=async()=>{
  const auth=await confirmAuth();if(!auth||auth.state)return;
  try{return await api<Pending>('/api/login/request',{method:'POST',body:{}});}
  catch(e){if(e instanceof ApiError&&e.code==='ALREADY_AUTHENTICATED'){await confirmAuth();return;}throw e;}
 };
 return starting??=Promise.resolve(navigator.locks?navigator.locks.request('kanvas-login-init',recover):recover()).finally(()=>{starting=undefined;});
}
export function DeviceLogin(){
 const [request,setRequest]=useState<Pending>(),[error,setError]=useState(''),[email,setEmail]=useState(false),[time,setTime]=useState(Date.now());
 useEffect(()=>{
  let live=true,busy=false,initialized=false,replacedMissing=false,stopped=false,retryAt=0;
  const check=async(resume=false)=>{
   if(!live||busy||stopped||Date.now()<retryAt)return;
   busy=true;
   try{
    if(resume&&initialized){const auth=await confirmAuth();if(!live||!auth||auth.state)return;}
    let current:Pending|undefined;
    if(!initialized){current=await initialize();if(!current)return;initialized=true;}
    else {
     try{current=await api<Pending>('/api/login/status');replacedMissing=false;}
     catch(e){
      if(!(e instanceof ApiError&&e.status===401))throw e;
      if(replacedMissing){stopped=true;setRequest(undefined);throw new Error('This screen could not keep its sign-in cookie. Enable cookies and reload.');}
      replacedMissing=true;initialized=false;return;
     }
    }
    if(!live)return;setRequest(current);setError('');
    if(current.status==='approved'){
     try{const result=await api<{viewerUrl:string}>('/api/login/claim',{method:'POST',body:{}});if(live){stopped=true;location.assign(result.viewerUrl);}}
     catch(e){if((await confirmAuth())?.state)return;throw e;}
    }else if(current.status==='claimed'){await confirmAuth();}
   }catch(e){if(live){setError(errorMessage(e));retryAt=Date.now()+(e instanceof ApiError&&e.status===429?60000:3000);}}
   finally{busy=false;}
  };
  const resume=()=>{if(!document.hidden)void check(true);};
  void check();const timer=setInterval(()=>{setTime(Date.now());void check();},1000);
  window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
 },[]);
 const remaining=Math.max(0,Math.ceil(((request?Date.parse(request.expiresAt):time)-time)/1000));
 return <main className="device-login"><Wordmark/><section aria-label="Account sign-in"><h1>Sign in on this screen</h1>{email?<><EmailRequest/><button className="login-email" onClick={()=>setEmail(false)}>Back to sign-in code</button></>:<><p>Say or type this code to your agent, then confirm the screen details.</p>{request&&<div className="login-letters" aria-label={`Sign-in code ${request.code}`}>{[...request.code].map((letter,i)=><div key={i}><strong>{letter}</strong><span>{request.phonetic[i]}</span></div>)}</div>}{request&&<CopyCode code={request.code}/>}<p role="status">{request?.status==='pending'?`New code in ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`:request?.status==='approved'?'Signing in…':request?`Request ${request.status}. Reload to start again.`:'Getting your code…'}</p><button className="login-email" onClick={()=>setEmail(true)}>Have a keyboard? Sign in with email instead</button></>}{error&&<p role="alert">{error}</p>}<p className="login-getting-started">New to Kanvas? <a href="https://open-kanvas.ai/#getting-started" target="_blank" rel="noopener noreferrer">Connect your AI agent first.</a></p></section></main>;
}

/** The code as one selectable run of text with an understated one-tap copy,
 * so it can be pasted into a text chat instead of being memorised. */
export function CopyCode({code}:{code:string}){
 const [copied,setCopied]=useState(false);
 useEffect(()=>{if(!copied)return;const timer=setTimeout(()=>setCopied(false),1800);return()=>clearTimeout(timer);},[copied]);
 useEffect(()=>setCopied(false),[code]);
 const copy=async()=>{
  try{await navigator.clipboard.writeText(code);setCopied(true);return;}catch{/* Older or insecure contexts: fall back to a selection copy. */}
  try{const field=document.createElement('textarea');field.value=code;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();const done=document.execCommand('copy');field.remove();if(done)setCopied(true);}catch{/* The text itself stays selectable. */}
 };
 return <div className="login-code-copy"><code className="login-code-text" aria-label="Sign-in code as text">{code}</code><button type="button" className="login-code-copy-button" onClick={()=>void copy()} aria-label={copied?'Code copied':'Copy code'} data-copied={copied||undefined}>
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{copied?<path d="m5 12.5 4.5 4.5L19 7.5"/>:<><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></>}</svg>
  <span aria-live="polite">{copied?'Copied':''}</span></button></div>;
}
