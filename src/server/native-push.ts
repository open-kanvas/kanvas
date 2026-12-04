import {z} from 'zod';
import {hash,opaque} from './auth.js';
import {AppError} from './store.js';
import type {NativeDevices,NativeDevice,NativeOwnerPrincipal} from './native-devices.js';
export type NativeOutcome='approved'|'denied'|'stopped'|'released'|'acknowledged';
export interface NativeAnswer {sessionId:string;itemId:string;requestId:string;expectedRevision:number;outcome:NativeOutcome}
export interface NativeNotification {ownerId:string;sessionId:string;displayId:string;itemId:string;revision:number;deadlineAt:number;kind:'decision'|'hold'|'checkin';urgency?:'quiet'|'normal'|'urgent';actions:NativeOutcome[];notificationContent?:boolean;notification?:{title?:string;body?:string}}
export interface NativeEnvelope {type:'kanvas.decision';deviceId:string;expiresAt:number;contentAllowed:boolean;itemId:string;sessionId:string;revision:number;kind:string;urgency:'quiet'|'normal'|'urgent';title:string;body:string;url:string;actions:{action:NativeOutcome;title:string}[];actionToken?:string}
export interface NativeTransport {send(token:string,payload:NativeEnvelope):Promise<{id:string}>}
export interface NativePushOptions {transport?:NativeTransport;fcm?:{projectId:string;accessToken:()=>Promise<string>;fetch?:typeof fetch}}
interface Registration {id:string;ownerId:string;token:string;updatedAt:number}
interface ActionGrant {id:string;deviceId:string;ownerId:string;sessionId:string;itemId:string;revision:number;expiresAt:number;actions:NativeOutcome[];usedAt?:number;outcome?:NativeOutcome;result?:unknown}
const unavailable=()=>new AppError('NATIVE_ACTION_UNAVAILABLE','Notification action is unavailable, expired or already used.',409);
const labels:Record<NativeOutcome,string>={approved:'Approve',denied:'Deny',stopped:'Stop',released:'Release',acknowledged:'Acknowledge'};
/** Real HTTP-v1 transport; credential acquisition belongs to the embedding deployment. */
export function fcmTransport(options:NonNullable<NativePushOptions['fcm']>):NativeTransport{
 if(!/^[a-z][a-z0-9-]{4,62}$/.test(options.projectId))throw new Error('Invalid FCM project id.');
 return {async send(token,payload){
  const response=await (options.fetch??fetch)('https://fcm.googleapis.com/v1/projects/'+options.projectId+'/messages:send',{method:'POST',headers:{Authorization:'Bearer '+await options.accessToken(),'Content-Type':'application/json'},body:JSON.stringify({message:{token,data:{payload:JSON.stringify(payload)},android:{priority:payload.urgency==='urgent'?'HIGH':'NORMAL',ttl:'300s'}}}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new AppError('NATIVE_PUSH_FAILED','Native notification provider rejected delivery.',502);
  const result=await response.json() as {name?:string};if(!result.name)throw new AppError('NATIVE_PUSH_FAILED','Native provider returned no receipt.',502);return {id:result.name};
 }};
}
export function notificationEnvelope(n:NativeNotification,deviceId:string):NativeEnvelope{
 const safe=(s:string|undefined,max:number)=>typeof s==='string'&&s.length<=max&&!/(bearer\s|sk-[a-z0-9]|api[_ -]?key|access[_ -]?token|password|-----BEGIN)/i.test(s)?s:undefined;
 const title=n.notificationContent?safe(n.notification?.title,80):undefined,body=n.notificationContent?safe(n.notification?.body,240):undefined;
 return {type:'kanvas.decision',deviceId,expiresAt:Math.min(Date.now()+300000,n.deadlineAt),contentAllowed:n.notificationContent===true,itemId:n.itemId,sessionId:n.sessionId,revision:n.revision,kind:n.kind,urgency:n.urgency??'normal',title:title??'Kanvas needs you',body:body??'Open Kanvas to review this request.',url:'/view/'+encodeURIComponent(n.sessionId)+'/'+encodeURIComponent(n.displayId),actions:[...new Set(n.actions)].slice(0,3).map(action=>({action,title:labels[action]}))};
}
export class NativePush {
 readonly transport?:NativeTransport;
 constructor(readonly devices:NativeDevices,options:NativePushOptions={}){this.transport=options.transport??(options.fcm?fcmTransport(options.fcm):undefined);}
 status(){return {configured:!!this.transport,state:this.transport?'configured':'unconfigured'};}
 async register(d:NativeDevice,raw:unknown){d=await this.devices.current(d.id);if(d.type!=='phone'||d.sessionId)throw new AppError('FORBIDDEN','Only owner phones register notifications.',403);const {token}=z.strictObject({token:z.string().min(20).max(4096).regex(/^[A-Za-z0-9_:\-]+$/)}).parse(raw);
  const registrations=await this.devices.store.list<Registration>('native-registration');if(registrations.some(r=>r.token===token&&r.id!==d.id))throw new AppError('TOKEN_IN_USE','This push registration belongs to another device.',409);
  await this.devices.store.put('native-registration',{id:d.id,ownerId:d.ownerId,token,updatedAt:Date.now()});return {registered:true,...this.status()};
 }
 async notify(n:NativeNotification,current?:()=>Promise<NativeNotification|undefined>){
  if(!this.transport)return {state:'unconfigured' as const,sent:0};
  if(!Number.isSafeInteger(n.revision)||n.revision<0||n.deadlineAt<=Date.now()||n.actions.some(a=>!Object.hasOwn(labels,a)))throw new AppError('INVALID_NOTIFICATION','Invalid bounded native notification.');
  let sent=0,failed=0;for(const r of (await this.devices.store.list<Registration>('native-registration')).filter(r=>r.ownerId===n.ownerId)){
   let flight:{network:Promise<{id:string}>}|undefined;
   try{flight=await this.devices.store.atomic(async()=>{
    const latest=current?await current():n;if(!latest||latest.ownerId!==n.ownerId||latest.itemId!==n.itemId||latest.revision!==n.revision)return;
    const d=await this.devices.current(r.id),registration=await this.devices.store.get<Registration>('native-registration',r.id);if(!registration||registration.token!==r.token)return;if(d.ownerId!==n.ownerId||d.type!=='phone'||d.sessionId)return;
    const envelope=notificationEnvelope(latest,d.id);if(envelope.expiresAt<=Date.now())return;
    if(envelope.actions.length&&this.devices.options.answer){
     const grants=await this.devices.store.list<ActionGrant>('native-action');for(const grant of grants)if(grant.expiresAt<=Date.now())await this.devices.store.delete('native-action',grant.id);
     if(grants.filter(g=>g.deviceId===d.id&&g.expiresAt>Date.now()).length>=100)throw new AppError('LIMIT_REACHED','Too many pending native actions.',429);
     const token=opaque();await this.devices.store.put('native-action',{id:hash(token),deviceId:d.id,ownerId:d.ownerId,sessionId:n.sessionId,itemId:n.itemId,revision:n.revision,expiresAt:envelope.expiresAt,actions:envelope.actions.map(a=>a.action)});envelope.actionToken=token;
    }else envelope.actions=[];
    if(current){const final=await current();if(!final||final.ownerId!==n.ownerId||final.itemId!==n.itemId||final.revision!==n.revision)return;const refreshed=notificationEnvelope(final,d.id);if(refreshed.expiresAt<=Date.now())return;Object.assign(envelope,refreshed,{actions:envelope.actions,actionToken:envelope.actionToken});}
    const network=this.transport!.send(r.token,envelope);void network.catch(()=>{});return {network};
   });if(flight){await flight.network;sent++;}}catch{failed++;}
  }return {state:'configured' as const,sent,failed};
 }
 async action(p:NativeOwnerPrincipal,raw:unknown){
  const a=z.strictObject({token:z.string().min(20).max(200),outcome:z.enum(['approved','denied','stopped','released','acknowledged'])}).parse(raw);
  if(!this.devices.options.answer)throw new AppError('NATIVE_ACTION_UNCONFIGURED','Native decision adapter is not configured.',503);
  return this.devices.store.atomic(async()=>{
   const d=await this.devices.current(p.nativeDeviceId),g=await this.devices.store.get<ActionGrant>('native-action',hash(a.token));
   if(d.ownerId!==p.userId||d.type!=='phone'||d.sessionId||!g||g.ownerId!==p.userId||g.deviceId!==d.id||g.expiresAt<=Date.now()||!g.actions.includes(a.outcome))throw unavailable();
   if((await this.devices.service.access(p,g.sessionId,'owner')).ownerId!==p.userId)throw unavailable();
   if(g.usedAt){if(g.outcome!==a.outcome)throw unavailable();return g.result;}
   const result=await this.devices.options.answer!(p,{sessionId:g.sessionId,itemId:g.itemId,requestId:'native-'+g.id,expectedRevision:g.revision,outcome:a.outcome});
   g.usedAt=Date.now();g.outcome=a.outcome;g.result=result;await this.devices.store.put('native-action',g);return result;
  });
 }
}
