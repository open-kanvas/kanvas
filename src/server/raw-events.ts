import {safeTelemetryCode,opaqueId,failureReason,safeLimitLayer,type FailureReason} from './telemetry-reasons.js';
import {KANVAS_VERSION} from '../shared/version.js';
import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID,createHash} from 'node:crypto';
import type {Store} from './store.js';
import type {AuthPrincipal} from './auth.js';
export interface EventContext {correlationId?:string; failure?:FailureReason; limitLayer?:string;operation?:string;userId?:string;principal?:string;sessionId?:string;displayId?:string;client?:Record<string,unknown>;activityKind?:'heartbeat'|'interaction'}
export const eventContext=new AsyncLocalStorage<EventContext>();
export function attribute(p:AuthPrincipal){const c=eventContext.getStore();if(c){c.userId=p.userId;c.principal=p.tokenId?`token:${p.tokenId}`:`user:${p.userId}`;}}
const fields=['deviceId','windowId','commandId','reason','template','revision','status','stage','type','operation','event','kind','role','locked','visible','width','height','renderedRevision','durationMs','elapsedMs','attempts','clientRelease','release'] as const;
const scalar=(v:unknown)=>typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&/^[A-Za-z0-9_.:/ -]{0,120}$/.test(v);
/** Explicit structural allowlist: never include raw content, arguments, tokens,
 * passwords, query strings, URLs, report prose, labels or arbitrary payloads. */
export function eventProperties(value:Record<string,unknown>){
 const out:Record<string,unknown>={};
 for(const key of fields)if(scalar(value[key]))out[key]=value[key];
 for(const key of ['code','errorCode']){const code=safeTelemetryCode(value[key]);if(code)out[key]=code;}
 // Lifecycle records encode the terminal outcome in their server-owned stage,
 // unlike updates/navigation and tool invocations, which carry status.
 if(value.status==='failed'||typeof value.stage==='string'&&value.stage.endsWith('.failed')){const failure=failureReason(value.errorCode??value.code);Object.assign(out,failure);}
 if(typeof value.documentId==='string'&&/^sha256:[a-f0-9]{64}$/.test(value.documentId))out.documentId=value.documentId;
 for(const key of ['documentId','updateId','invocationId','correlationId']){const id=opaqueId(value[key]);if(id)out[key]=id;}
 const view=value.view;
 if(view&&typeof view==='object'&&typeof (view as any).template==='string')out.template=(view as any).template;
 return out;
}
/** Only store-owned document keys enter here; output never exposes a credential-shaped key. */
export function documentCorrelationId(kind:string,key:string){return opaqueId(key)??'sha256:'+createHash('sha256').update(kind+'\0'+key).digest('hex');}
export async function rawEvent(store:Store,eventType:string,input:{userId?:string;principal?:string;sessionId?:string;displayId?:string;operation?:string;status?:string;durationMs?:number;client?:Record<string,unknown>;properties?:Record<string,unknown>}={}){
 const c=eventContext.getStore();
 const correlationId=opaqueId(c?.correlationId);
 const userId=c?.userId??input.userId;
 const activityKind=c?.activityKind??eventActivityKind(eventType,input.operation);
 if(userId&&activityKind==='interaction')await store.query('UPDATE users SET last_seen_at=clock_timestamp() WHERE id=$1',[userId]);
 await store.query('INSERT INTO events(event_id,user_id,principal,session_id,display_id,event_type,operation,status,duration_ms,client_context,properties) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb)',[randomUUID(),userId??null,input.principal??c?.principal??null,input.sessionId??c?.sessionId??null,input.displayId??c?.displayId??null,eventType,input.operation??null,input.status??null,input.durationMs??null,JSON.stringify({...c?.client,...input.client}),JSON.stringify({...input.properties,activityKind,...(correlationId?{correlationId}:{}),serverVersion:KANVAS_VERSION})]);
}
export const trackedKinds=new Set(['image-diagnostic','delivery-paint','navigation','navigation-receipt','pin-receipt','progress-receipt','chat-receipt','view-pin','session','display','display-history','update','lifecycle','registered-device','audit-event','tool-log-event','diagnostic','navigation-command','navigation-ack','invitation','group-member','pairing','device-privacy','satisfaction-response','interaction','account-entry','browser','device-login','device-request','email-signin','screen-enrollment','agent-connection','work','publish-intent','publish-receipt','toast']);

/** Keep user mutations even where no document/audit event exists (for example uploads).
 * Route templates, never supplied paths/query strings, are used for this decision. */
export function recordHttpOperation(category:'agent'|'account'|'api'|'page',status:number,operation=''){
 // Monitor-stream posts are live-only: neither a success nor a rejection becomes a stored event row.
 if(operation==='POST /in/:token')return false;
 if(/^GET \/api\/picker\//.test(operation)&&status<400)return false;
 if(status>=400)return true;
 if(category==='account'&&new Set(['GET /api/auth/me','POST /api/auth/activity','GET /api/auth/email/status','POST /api/auth/email/connection-status']).has(operation))return false;
 if(category!=='api')return true;
 if(!/^(POST|PUT|PATCH|DELETE) /.test(operation))return false;
 const path=operation.slice(operation.indexOf(' ')+1);
 if(path==='/api/diagnostics'||/^\/api\/devices\/:deviceId(?:\/windows\/:windowId)?\/report$/.test(path))return false;
 if(/^\/api\/sessions\/:id\/displays\/:displayId\/(observe|applied|delivery|paint-timing|navigation\/(viewport|ack)|video-commands\/:commandId\/result|picture-in-picture\/:sourceDisplayId\/video-commands\/:commandId\/result)$/.test(path))return false;
 return true;
}

/** Mark the actual decision branch, never inspect response bodies or guess causes from status. */
export function markFailure(code:unknown,limitLayer?:unknown){
 const context=eventContext.getStore();
 if(!context)return;
 context.failure=failureReason(code);
 const layer=safeLimitLayer(limitLayer);
 if(layer)context.limitLayer=layer;
}
export function requestFailureProperties(status:number,context=eventContext.getStore()){
 const correlationId=opaqueId(context?.correlationId), limitLayer=safeLimitLayer(context?.limitLayer);
 const failure=context?.failure?failureReason(context.failure.errorCode):undefined;
 return {...(correlationId?{correlationId}:{}),...(status>=400||failure?failure??failureReason(undefined):{}),...(limitLayer?{limitLayer}:{})};
}
// Fixed-size process-local counters, separate from the database that may be failing.
const recordingFailures={http:0,tool:0};
export function noteRecordingFailure(surface:keyof typeof recordingFailures){
 const count=recordingFailures[surface]=Math.min(Number.MAX_SAFE_INTEGER,recordingFailures[surface]+1);
 // At most 32 fixed-text warnings per surface per process, with no exception/input.
 if(count<=2147483648&&(count&(count-1))===0)console.warn('KANVAS telemetry recording failed',surface,count);
}
export function telemetryRecordingHealth(){return {...recordingFailures};}

/** Presence/viewport maintenance is not engagement. Historical display.update
 * lacks field evidence: exclude it rather than invent engagement. */
export function eventActivityKind(eventType:string,operation?:string):'heartbeat'|'interaction' {
 if(operation==='kanvas.display.update'||operation==='display.update'||operation==='POST /api/auth/activity'||operation==='GET /api/auth/me'||['document.registered-device','document.browser','document.navigation-ack','document.delivery-paint','browser.event'].includes(eventType))return 'heartbeat';
 return 'interaction';
}
