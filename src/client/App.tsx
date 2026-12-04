import {DeviceLogin} from "./DeviceLogin";
import {NativeLifecycle} from "./NativeLifecycle";
import {DevicePrivacyBoundary} from './DevicePrivacy';
import {parseKioskRoute} from '../shared/satisfaction';
import {SatisfactionKiosk,KioskUnavailable} from './SatisfactionKiosk';
import {ReauthenticationPrompt} from './BrowserSessions';
import { SessionEntry } from './PublicSession';
import { DeviceReceiver, LiveEntry } from './DeviceReceiver';
import { Suspense, lazy, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './hooks';
import { AuthScreen, ConsentScreen, ConnectorSignin, DeviceConnectScreen, type ViewerRoute } from './Auth';
import { Wordmark } from './icons';
import { viewerPath } from './api';
import { ShareScreen, parseShareRoute } from './Share';
import { EmailConfirmation, takeEmailFragment } from './EmailSignin';
import { Overview } from './Overview';
import { Welcome } from './Welcome';
const initialEmailToken = typeof window === 'undefined' ? undefined : takeEmailFragment();
const RemotePointer=lazy(()=>import('./pointing/RemotePointer').then(module=>({default:module.RemotePointer})));
const Viewer = lazy(() => import('./Viewer').then(module => ({ default: module.Viewer })));
const Workspace = lazy(() => import('./Workspace').then(module => ({ default: module.Workspace })));

export function parseViewerRoute(pathname: string): ViewerRoute | undefined {
  const match = /^\/view\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  if (!match) return;
  try { return { sessionId: decodeURIComponent(match[1]), displayId: decodeURIComponent(match[2]) }; } catch { return; }
}
function Router({ emailToken }: { emailToken?: string }) {
  const auth = useAuth();
  if(emailToken&&!parseKioskRoute(window.location.pathname))return <EmailConfirmation token={emailToken}/>;
  const viewer = parseViewerRoute(window.location.pathname), authorize = new URLSearchParams(window.location.search).get('authorize');
  if (auth.loading) return <main className="app-loading"><Wordmark /><span className="spinner" /><span>Opening your space…</span></main>;
  // Legacy restricted installations recover through normal full-account code sign-in.
  if(window.KanvasNative&&(!auth.user||auth.nativeViewOnly||auth.viewOnly||auth.captureOnly||auth.receiverDeviceId))return <DeviceLogin/>;
  const kiosk=parseKioskRoute(window.location.pathname);
  if(kiosk)return auth.user&&!auth.captureOnly&&(!auth.viewOnly||auth.sessionId===kiosk.sessionId&&auth.displayId===kiosk.displayId)?<SatisfactionKiosk {...kiosk}/>:<KioskUnavailable/>;
  if (!auth.user && auth.error) return <main className="app-loading"><Wordmark /><h1>Couldn’t open your workspace.</h1><p role="alert">{auth.error}</p><button className="button button-primary" onClick={() => void auth.refresh().catch(() => {})}>Try connecting again</button></main>;
  // OAuth intent takes precedence over all display/home entry routes. A paired
  // screen represents its owner for viewing only, never account consent.
  if (window.location.pathname === '/connect') return <DeviceConnectScreen/>;
  if (authorize !== null) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(authorize)) return <main className="consent-layout"><Wordmark/><h1>This connection request is invalid.</h1><p>Return to your agent and choose Connect again.</p><a href="/">Return to KANVAS</a></main>;
    return <ConnectorSignin key={authorize} requestId={authorize}/>;
  }
  const shareId = parseShareRoute(window.location.pathname);
  if (shareId) return <ShareScreen key={shareId} shareId={shareId} />;
  const invitation = /^\/welcome\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  if (invitation) return <Welcome key={invitation[1]} invitationId={invitation[1]} />;
  const sessionEntry=/^\/session\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  if(sessionEntry)return <SessionEntry sessionId={sessionEntry[1]}/>;
  if(viewer&&!auth.viewOnly&&!auth.nativeViewOnly)return <SessionEntry {...viewer}/>;
  if (!auth.user) return <AuthScreen viewer={viewer} />;
  const pointer=/^\/pointer\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/?$/.exec(window.location.pathname);
  if(pointer&&!auth.captureOnly)return <RemotePointer sessionId={pointer[1]} displayId={pointer[2]}/>;
  if (auth.viewOnly && auth.sessionId && auth.displayId && (!viewer || viewer.sessionId !== auth.sessionId || viewer.displayId !== auth.displayId)) {
    window.location.replace(viewerPath(auth.sessionId, auth.displayId)); return <main className="app-loading"><span className="spinner" />Opening the approved display…</main>;
  }
  if (viewer) return <Viewer key={`${viewer.sessionId}:${viewer.displayId}`} {...viewer} />;

  // The root URL is the account home (sessions, new session, account). Screens
  // and installed apps use the live start page, /start.
  if(auth.viewOnly&&auth.sessionId&&!auth.displayId){window.location.replace(`/session/${encodeURIComponent(auth.sessionId)}`);return <main className="app-loading">Opening approved session…</main>;}
  if(window.location.pathname==='/console')return <Workspace/>;
  if(window.location.pathname==='/')return <Overview/>;
  if(['/start','/home'].includes(window.location.pathname)){window.location.replace('/');return <Overview/>;}
  if (window.location.pathname !== '/') return <main className="app-loading"><Wordmark /><h1>This page is not here.</h1><a href="/">Return to your workspace</a></main>;
  return <Workspace />;
}
function AccountBoundary({emailToken}:{emailToken?:string}) {
  const auth=useAuth();
  if(parseKioskRoute(window.location.pathname))return <Router/>;
  // Confirmation is one-shot: another tab completing it must not remount and inspect the consumed link.
  if(emailToken)return <EmailConfirmation key={emailToken} token={emailToken}/>;
  // An account switch in another tab must discard cached workspace/device data.
  return <DeviceReceiver key={`${auth.user?.id??'signed-out'}:${auth.sessionId??''}:${auth.displayId??''}`} suspended={Boolean(emailToken)}><Router emailToken={emailToken}/></DeviceReceiver>;
}
export default function App() {
  const [emailToken,setEmailToken]=useState(initialEmailToken);
  useEffect(()=>{const changed=()=>{const token=takeEmailFragment();if(token)setEmailToken(token);};window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
  return <DevicePrivacyBoundary><AuthProvider><NativeLifecycle/>{!parseKioskRoute(window.location.pathname)&&<ReauthenticationPrompt/>}<Suspense fallback={<main className="app-loading"><Wordmark /><span className="spinner" /></main>}><AccountBoundary emailToken={emailToken}/></Suspense></AuthProvider></DevicePrivacyBoundary>; }
