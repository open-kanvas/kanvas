import {useEffect,useState} from 'react';
import {api,errorMessage} from './api';
/** Narrow native grant home: web content, without owner account controls. */
export function NativeHome(){
 const [sessions,setSessions]=useState<{id:string;name:string}[]>([]),[error,setError]=useState('');
 useEffect(()=>{void api<{id:string;name:string}[]>('/api/sessions').then(setSessions).catch(e=>setError(errorMessage(e)));},[]);
 return <main className="account-overview"><h1>Your sessions</h1><div className="overview-sessions">{sessions.map(s=><section className="overview-session" key={s.id}><h2><a href={'/session/'+encodeURIComponent(s.id)}>{s.name}</a></h2></section>)}</div>{error&&<p role="alert">{error}</p>}<p>This installation has read-only viewing access. Sign in with your owner account to manage Kanvas.</p></main>;
}
