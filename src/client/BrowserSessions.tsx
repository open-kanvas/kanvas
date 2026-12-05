import {useEffect,useState} from 'react';
import {useAuth} from './hooks';
import {Button,Modal} from './components/ui';
import {EmailRequest} from './EmailSignin';
export function ReauthenticationPrompt(){
  const auth=useAuth(),[open,setOpen]=useState(false);
  useEffect(()=>{const show=()=>setOpen(true);window.addEventListener('kanvas:reauth-required',show);return()=>window.removeEventListener('kanvas:reauth-required',show);},[]);
  useEffect(()=>setOpen(false),[auth.user?.id]);
  if(!open||!auth.user)return null;
  return <Modal title="Confirm it's you" onClose={()=>setOpen(false)}><p>Changing account access needs a recent sign-in. Your workspace is still open, and the action has not been applied.</p><p>Confirm the email link on this device, or approve this browser using the matching code. You will return here to review and try the action again. Unsaved form edits may need to be entered again after sign-in.</p><EmailRequest accountEmail={auth.user.username}/><Button variant="secondary" onClick={()=>setOpen(false)}>Keep working without changing access</Button></Modal>;
}
