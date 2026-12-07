import {receivedView} from './delivery-timing';
import {diagnostic} from './frontend-diagnostics';
import { viewerTabId } from './renderers/Navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SessionEvent } from '../shared/types';
import { api, ApiError, authGeneration, confirmAuth, errorMessage, sessionPath, setCsrfToken, type SessionDetail, type User } from './api';

interface AuthState { browserSessionId?:string; nativeDeviceId?:string;nativeViewOnly?:boolean; user: User | null; loading: boolean; previouslyAuthenticated?: boolean; signoutReason?:string; error?: string | null; receiverDeviceId?:string; viewOnly?: boolean; captureOnly?: boolean; interactive?: boolean; sessionId?: string; displayId?: string; refresh: () => Promise<void>; logout: () => Promise<void> }
const AuthContext = createContext<AuthState>({ user: null, loading: true, refresh: async () => {}, logout: async () => {} });
export const useAuth = () => useContext(AuthContext);
const returningScreenKey = 'kanvas:authenticated-before';
function returningScreen() {
  // A non-secret, per-tab UX hint only: authorization always comes from /me.
  // Preserve deliberate sign-out/revocation across reloads without storing identity.
  try { return sessionStorage.getItem(returningScreenKey) === 'true'; } catch { return false; }
}
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [previouslyAuthenticated, setPreviouslyAuthenticated] = useState(returningScreen);
  const [scope, setScope] = useState<{ browserSessionId?:string; nativeDeviceId?:string;nativeViewOnly?:boolean; receiverDeviceId?:string; viewOnly?: boolean; captureOnly?: boolean; interactive?: boolean; sessionId?: string; displayId?: string }>({});
  const [signoutReason,setSignoutReason]=useState<string>();
  const [authError, setAuthError] = useState<string | null>(null);
  const apply = useCallback((value:Awaited<ReturnType<typeof confirmAuth>>)=>{
    if(!value||value.generation!==authGeneration())return;
    if(value.state){
      const state=value.state;setPreviouslyAuthenticated(true);setSignoutReason(undefined);
      try{sessionStorage.setItem(returningScreenKey,'true');}catch{/* Per-tab hint only. */}
      setUser(state.user);setScope({browserSessionId:state.browserSessionId,nativeDeviceId:state.nativeDeviceId,nativeViewOnly:state.nativeViewOnly,receiverDeviceId:state.receiverDeviceId,viewOnly:state.viewOnly,captureOnly:state.captureOnly,interactive:state.interactive,sessionId:state.sessionId,displayId:state.displayId});setAuthError(null);
    }else{setUser(null);setScope({});setAuthError(null);setSignoutReason(value.reason);}
    setLoading(false);
  },[]);
  const refresh=useCallback(async()=>{
    const started=authGeneration();
    try{apply(await confirmAuth());}
    catch(error){if(started===authGeneration())setAuthError(errorMessage(error));throw error;}
    finally{if(started===authGeneration())setLoading(false);}
  },[apply]);
  useEffect(()=>{void refresh().catch(()=>{});},[refresh]);
  useEffect(()=>{
    const confirmed=(event:Event)=>apply((event as CustomEvent).detail);
    const resume=()=>{if(!document.hidden)void refresh().catch(()=>{});};
    window.addEventListener('kanvas:auth-confirmed',confirmed);window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
    return()=>{window.removeEventListener('kanvas:auth-confirmed',confirmed);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
  },[apply,refresh]);
  useEffect(()=>{
    if(!user||scope.nativeViewOnly||scope.viewOnly||scope.captureOnly)return;
    let last=0,busy=false;
    const active=(event:Event)=>{
      if(!event.isTrusted||document.hidden||!document.hasFocus()||busy||Date.now()-last<5*60000)return;
      last=Date.now();busy=true;
      void api('/api/auth/activity',{method:'POST',body:{},headers:{'X-Kanvas-Activity':'foreground'}}).catch(()=>{}).finally(()=>{busy=false;});
    };
    const events=['pointerdown','keydown','touchstart'];for(const event of events)window.addEventListener(event,active,{passive:true});
    return()=>{for(const event of events)window.removeEventListener(event,active);};
  },[user?.id,scope.nativeViewOnly,scope.viewOnly,scope.captureOnly]);
  const logout = async () => {
    // Once auth clears, keep the old route behind a neutral boundary until root loads.
    // Keep the signed-in caller mounted while pending so failures retain its error UI.
    setSigningOut(true);
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); }
    catch (error) { setSigningOut(false); throw error; }
    setCsrfToken(''); setUser(null); setScope({}); setAuthError(null);
    window.location.replace('/');
  };
  return <AuthContext.Provider value={{ user, loading: loading || (signingOut && !user), previouslyAuthenticated, signoutReason, error: authError, ...scope, refresh, logout }}>{children}</AuthContext.Provider>;
}

export type ConnectionState = 'connecting' | 'live' | 'offline' | 'closed';

/** Key-order-independent structural equality for JSON configuration values. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().filter(key => (value as Record<string, unknown>)[key] !== undefined).map(key => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value ?? null);
}
export function sameConfig(a: unknown, b: unknown): boolean {
  return a === b || stableJson(a) === stableJson(b);
}
export function useSession(id: string | null, displayId?: string, remotePointer=false) {
  const auth=useAuth(),canReturnHome=Boolean(auth.user)&&!auth.viewOnly&&!auth.captureOnly&&!auth.nativeViewOnly;
  const [pointerReceiver,setPointerReceiver]=useState('');
  const [epoch, setEpoch] = useState(0);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const generation = useRef(0);
  const inFlight = useRef(false);
  const refreshAgain = useRef(false);
  const ended = useRef(false);
  const streamOpen = useRef(false);
  const reload = useCallback(async () => {
    if (!id || ended.current) return;
    if (!navigator.onLine) { setConnection('offline'); setLoading(false); return; }
    if (inFlight.current) { refreshAgain.current = true; return; }
    inFlight.current = true;
    const currentGeneration = generation.current;
    try {
      const state = await api<SessionDetail>(`${sessionPath(id)}${displayId ? `?displayId=${encodeURIComponent(displayId)}&tabId=${encodeURIComponent(viewerTabId())}` : ''}`);
      for(const d of state.displays)receivedView(id,d.id,d.revision);
      for(const update of state.updates.slice(0,2)){const target=displayId??update.displayIds[0];diagnostic({event:'update-received',sessionId:id,displayId:target,updateId:update.id,revision:target?update.revisions[target]:undefined});}
      // A snapshot started before the stream closed must not resurrect an ended session.
      if (currentGeneration !== generation.current || ended.current) return;
      if (state.session.endedAt) {
        ended.current = true; setDetail(null); setConnection('closed'); if(canReturnHome)window.location.replace('/');
      } else {
        setDetail(previous => previous ? {
          ...state,
          // Keep the previous object only when the effective configuration is
          // unchanged. Layered appearance (session context, team/organization
          // defaults) changes without bumping session.configRevision, so the
          // revision alone must never pin a stale theme on an open display.
          session: { ...state.session, config: sameConfig(previous.session.config, state.session.config) ? previous.session.config : state.session.config },
          displays: state.displays.map(display => {
            const old = previous.displays.find(item => item.id === display.id);
            // Viewport/presence/ack changes must not reset a map camera or an in-progress local inspection.
            return old && (old.revision === display.revision || JSON.stringify(old.view) === JSON.stringify(display.view)) ? { ...display, view: old.view } : display;
          }),
        } : state);
        setError(null);
        setConnection(!navigator.onLine ? 'offline' : streamOpen.current ? 'live' : 'connecting');
      }
    } catch (error) {
      if (currentGeneration !== generation.current || ended.current) return;
      if (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) {
        ended.current = true; setDetail(null); setConnection('closed');
        if(canReturnHome&&[404,410].includes(error.status))window.location.replace('/');
      } else setConnection('offline');
      setError(errorMessage(error));
    } finally {
      if (currentGeneration === generation.current) {
        inFlight.current = false;
        setLoading(false);
        if (refreshAgain.current && !ended.current) { refreshAgain.current = false; void reload(); }
      }
    }
  }, [id, displayId, epoch, remotePointer, canReturnHome]);

  useEffect(() => {
    generation.current += 1; inFlight.current = false; refreshAgain.current = false; ended.current = false; streamOpen.current = false;
    setDetail(null); setError(null); setLoading(Boolean(id)); setConnection(id ? 'connecting' : 'closed');
    if (!id) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let eventSource: EventSource | null = null;
    const refreshSoon = () => {
      if (disposed || timer || !navigator.onLine) return;
      timer = setTimeout(() => { timer = undefined; void reload(); }, 70);
    };
    const connect = () => {
      if (disposed || ended.current || !navigator.onLine) return;
      window.dispatchEvent(new Event('kanvas:pointer-receiver-retired'));eventSource?.close(); streamOpen.current = false; setPointerReceiver(''); setConnection('connecting');
      const source = new EventSource(`${sessionPath(id)}/events${remotePointer?'?remotePointer=true&':'?'}${displayId ? `displayId=${encodeURIComponent(displayId)}&tabId=${encodeURIComponent(viewerTabId())}` : ''}`, { withCredentials: true });
      eventSource = source;
      source.onopen = () => {
        diagnostic({event:'stream-open',sessionId:id,displayId});
        if (disposed || eventSource !== source || ended.current || !navigator.onLine) return;
        streamOpen.current = true; setConnection('live'); void reload();
      };
      source.onerror = () => {
        diagnostic({event:'stream-error',sessionId:id,displayId});
        if (disposed || eventSource !== source) return;
        streamOpen.current = false;
        if (!ended.current) { setConnection('offline'); void reload(); }
        else source.close();
      };
      source.addEventListener('change', (event) => {
        if (disposed || eventSource !== source || !navigator.onLine) return;
        try {
          const change = JSON.parse((event as MessageEvent<string>).data) as SessionEvent;
          if (change.sessionId !== id) return;
          // Sent once when the server has finished setting this stream up: read again, so a publish that landed
          // between the first read and the subscription is not missed.
          if ((change.type as string) === 'sync') { refreshSoon(); return; }
          if(change.type==='display'||change.type==='update')diagnostic({event:'update-received',sessionId:id,displayId:change.displayId,revision:change.revision,...(change.type==='update'&&change.data&&typeof change.data==='object'&&'id' in change.data?{updateId:String(change.data.id)}:{})});
          if (change.type === 'identify') {
            const identify = (change as SessionEvent & { identify?: Record<string, unknown> }).identify ?? {};
            window.dispatchEvent(new CustomEvent('kanvas:identify', { detail: { ...identify, sessionId: change.sessionId, displayId: change.displayId } }));
            return;
          }
          // Pointer marks have their own channel: nothing else in the window re-reads anything for a tap.
          if(change.type==='remote-pointer'){window.dispatchEvent(new CustomEvent('kanvas:remote-pointer',{detail:change}));return;}
          if (change.type === 'pointing') { window.dispatchEvent(new CustomEvent('kanvas:pointing', { detail: { sessionId: change.sessionId, displayId: change.displayId } })); return; }
          window.dispatchEvent(new CustomEvent('kanvas:session-change', { detail: { sessionId: change.sessionId, displayId: change.displayId, type: change.type } }));
          // Overlay notifications and pointer marks change no session detail; the receiving window re-reads them itself.
          if (change.type === 'toast') return;
          if (change.type === 'ended') {
            ended.current = true; streamOpen.current = false; setDetail(null); setConnection('closed'); source.close(); if(canReturnHome)window.location.replace('/'); return;
          }
          refreshSoon();
        } catch { refreshSoon(); }
      });
      source.addEventListener('pointer-receiver',event=>{if(disposed||eventSource!==source||ended.current||!navigator.onLine)return;try{setPointerReceiver(JSON.parse((event as MessageEvent<string>).data).receiverId);}catch{}});
      source.addEventListener('window-command',event=>{
        if(disposed||eventSource!==source||ended.current||!navigator.onLine)return;
        try{window.dispatchEvent(new CustomEvent('kanvas:window-command',{detail:JSON.parse((event as MessageEvent<string>).data)}));}catch{/* Invalid telemetry cannot target a window. */}
      });
    };
    const onOffline = () => {
      if (disposed || ended.current) return;
      // Existing SSE connections need not error immediately when a browser goes offline.
      diagnostic({event:'stream-close',sessionId:id,displayId});eventSource?.close(); eventSource = null; streamOpen.current = false;
      clearTimeout(timer); timer = undefined; setConnection('offline'); setLoading(false);
    };
    const onOnline = () => {
      if (!disposed && !ended.current) { connect(); void reload(); }
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    // Registration can finish after the first content connection. Reconnect
    // once so the same authenticated stream also owns this window receiver.
    const onDeviceRegistered=()=>{if(displayId)connect();};
    // A window that is really closing says so, so its leave is announced promptly;
    // every other dropped stream is treated by the server as a reconnect in progress.
    const onPageHide=(event:PageTransitionEvent)=>{if(displayId&&!remotePointer&&!event.persisted&&!disposed)void api(`${sessionPath(id)}/displays/${encodeURIComponent(displayId)}/leave`,{method:'POST',body:{tabId:viewerTabId()},keepalive:true}).catch(()=>{});};
    window.addEventListener('pagehide',onPageHide);
    window.addEventListener('kanvas:device-registered',onDeviceRegistered);
    if (navigator.onLine) { connect(); void reload(); } else onOffline();
    return () => {
      disposed = true; generation.current += 1; streamOpen.current = false;window.dispatchEvent(new Event('kanvas:pointer-receiver-retired')); eventSource?.close(); clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('offline', onOffline); window.removeEventListener('online', onOnline);
      window.removeEventListener('kanvas:device-registered',onDeviceRegistered);window.removeEventListener('pagehide',onPageHide);
    };
  }, [id, displayId, reload, remotePointer]);
  const reconnect = () => { if (navigator.onLine) setEpoch(value => value + 1); else setConnection('offline'); };
  return { detail, error, loading, connection, reload, reconnect, pointerReceiver };
}

export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async <T,>(task: () => Promise<T>): Promise<T | undefined> => {
    if (busy) return undefined;
    setBusy(true); setError(null);
    try { return await task(); }
    catch (error) { setError(errorMessage(error)); return undefined; }
    finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}

export function useMedia(query: string) {
  const [matches, setMatches] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}
