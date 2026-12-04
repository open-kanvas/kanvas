import {createPublicKey,verify} from 'node:crypto';
import type {Express,Request,Response} from 'express';
import {z} from 'zod';
import {hash,opaque,fullBrowser,type Auth,type AuthPrincipal,type BrowserSession} from './auth.js';
import {AppError,id,now} from './store.js';
import type {SessionRecord,DisplayRecord} from '../shared/types.js';
import type {KanvasService} from './domain.js';
import {NativePush,type NativePushOptions,type NativeAnswer} from './native-push.js';
export interface NativeDevice {id:string;ownerId:string;publicKey:string;type:'phone'|'tv';name:string;createdAt:string;expiresAt:number;revokedAt?:number;bootEnabled:boolean;pairingId?:string;pairingBrowserId?:string;sessionId?:string;displayId?:string;receiverDeviceId?:string;screenOnly?:boolean;targetVersion?:number}
export type NativeOwnerPrincipal=AuthPrincipal & {nativeDeviceId:string};
export interface NativeOptions extends NativePushOptions {answer?:(principal:NativeOwnerPrincipal,args:NativeAnswer)=>Promise<unknown>}
interface NativePairing {id:string;status:string;ownerId?:string;sessionId?:string;displayId?:string;browserSessionId?:string;grantExpiresAt?:number;shareId?:string}
interface NativeShare {status:string;expiresAt:string;ownerId:string;sessionId:string;displayId:string}
interface Challenge {id:string;deviceId:string;nonce:string;purpose:string;digest:string;expiresAt:number}
const purposes=z.enum(['register-push','settings','set-settings','action','share','bootstrap']);
const settingSchema=z.strictObject({bootEnabled:z.boolean()});
const identifier=z.string().min(1).max(128);
const denied=()=>new AppError('NATIVE_UNAUTHORIZED','Native device proof is unavailable, expired or revoked.',401);
function base64(value:string,max:number){if(value.length>max||!value.length||value.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw denied();const bytes=Buffer.from(value,'base64');if(bytes.toString('base64')!==value)throw denied();return bytes;}
export function nativeSigningText(c:Pick<Challenge,'id'|'nonce'|'purpose'|'digest'>){return ['kanvas-native-v1',c.id,c.nonce,c.purpose,c.digest].join(String.fromCharCode(10));}
/** Checked at each proof and retained-principal use; never a browser cookie renewal. */
export async function currentNative(auth:Auth,deviceId:string):Promise<NativeDevice>{
 const d=await auth.store.get<NativeDevice>('native-device',deviceId);
 if(!d||d.revokedAt||d.expiresAt<=Date.now()||!await auth.user(d.ownerId))throw denied();
 if(d.pairingId){
  const p=await auth.store.get<NativePairing>('pairing',d.pairingId);
  if(!p||p.status!=='approved'||p.ownerId!==d.ownerId||p.sessionId!==d.sessionId||p.displayId!==d.displayId||p.browserSessionId!==d.pairingBrowserId||!p.grantExpiresAt||p.grantExpiresAt<=Date.now())throw denied();
  if(p.shareId){const s=await auth.store.get<NativeShare>('share',p.shareId);if(!s||s.status!=='active'||Date.parse(s.expiresAt)<=Date.now()||s.ownerId!==d.ownerId||s.sessionId!==d.sessionId||s.displayId!==d.displayId)throw denied();}
 }
 if(d.screenOnly){
  if(d.type!=='tv'||!d.sessionId||!d.displayId||d.pairingId)throw denied();
  const session=await auth.store.get<SessionRecord>('session',d.sessionId),display=await auth.store.get<DisplayRecord>('display',d.displayId);
  if(!session||session.endedAt||session.ownerId!==d.ownerId||!display||display.sessionId!==session.id)throw denied();
 }
 return d;
}
export function nativePrincipal(d:NativeDevice):NativeOwnerPrincipal{return {userId:d.ownerId,nativeDeviceId:d.id,nativeTargetVersion:d.targetVersion,scopedSessionId:d.sessionId,scopedDisplayId:d.displayId,pairingId:d.pairingId,receiverDeviceId:d.receiverDeviceId,interactive:false};}
export class NativeDevices{
 readonly push:NativePush;readonly cookieName:string;
 constructor(readonly service:KanvasService,readonly options:NativeOptions={}){this.push=new NativePush(this,options);this.cookieName=service.auth.secure?'__Host-kanvas-native':'kanvas-native';}
 get store(){return this.service.store;}
 async current(deviceId:string){return currentNative(this.service.auth,deviceId);}
 summary(d:NativeDevice){return {deviceId:d.id,type:d.type,name:d.name,createdAt:d.createdAt,expiresAt:d.expiresAt,revokedAt:d.revokedAt,bootEnabled:d.bootEnabled,scope:d.screenOnly?'durable-screen':d.sessionId?'paired-display':'owner-view',targetVersion:d.targetVersion,sessionId:d.sessionId,displayId:d.displayId};}
 async enroll(session:BrowserSession,raw:unknown){
  const a=z.strictObject({publicKey:z.string().max(512),type:z.enum(['phone','tv']),name:z.string().trim().min(1).max(80),confirm:z.literal(true)}).parse(raw);
  let key;try{key=createPublicKey({key:base64(a.publicKey,512),format:'der',type:'spki'});}catch{throw new AppError('INVALID_NATIVE_KEY','A P256 SPKI public key is required.');}
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw new AppError('INVALID_NATIVE_KEY','A P256 SPKI public key is required.');
  if(!fullBrowser(session)&&(!session.pairingId||a.type!=='tv'||session.captureOnly))throw new AppError('FORBIDDEN','Only a current paired TV can enroll a scoped receiver.',403);
  return this.store.atomic(async()=>{
   const current=await this.store.get<BrowserSession>('browser',session.id);
   if(!current||current.userId!==session.userId||current.pairingId!==session.pairingId||current.scopedSessionId!==session.scopedSessionId||current.scopedDisplayId!==session.scopedDisplayId)throw denied();
   await this.service.auth.assertCurrent({userId:session.userId,browserId:session.id},'read',session.scopedSessionId);
   const devices=(await this.store.list<NativeDevice>('native-device')).filter(d=>d.ownerId===session.userId&&!d.revokedAt&&d.expiresAt>Date.now());
   if(devices.length>=30)throw new AppError('LIMIT_REACHED','Revoke an old native device before enrolling another.',429);
   if(devices.some(d=>d.publicKey===a.publicKey))throw new AppError('DEVICE_EXISTS','This key is already enrolled.',409);
   for(const old of (await this.store.list<NativeDevice>('native-device')).filter(d=>d.ownerId===session.userId&&(d.revokedAt||d.expiresAt<=Date.now()))){await this.store.delete('native-device',old.id);await this.store.delete('native-registration',old.id);await this.store.delete('native-view',old.id);}
   const d:NativeDevice={id:id(),ownerId:session.userId,publicKey:a.publicKey,type:a.type,name:a.name,createdAt:now(),expiresAt:Date.now()+365*86400000,bootEnabled:false,...(session.pairingId?{pairingId:session.pairingId,pairingBrowserId:session.id,sessionId:session.scopedSessionId,displayId:session.scopedDisplayId,receiverDeviceId:session.receiverDeviceId}:{})};
   await this.store.put('native-device',d);return this.summary(d);
  });
 }
 /** Explicit owner consent creates a NEW narrow grant. It never upgrades the temporary grant. */
 async authorizeScreen(p:AuthPrincipal,sourceId:string,raw:unknown){
  const a=z.strictObject({confirm:z.literal(true)}).parse(raw);void a;
  return this.store.atomic(async()=>{
   await this.service.fullAccount(p,'publish');await this.service.auth.requireFresh(p);
   if(!p.browserId)throw new AppError('FORBIDDEN','Use a current owner browser to authorize durable screen access.',403);
   const source=await this.current(sourceId);
   if(source.ownerId!==p.userId||source.type!=='tv'||!source.pairingId||!source.sessionId||!source.displayId)throw new AppError('FORBIDDEN','Choose your current temporary paired TV.',403);
   await this.service.display(p,source.sessionId,source.displayId,'owner');
   const session=await this.service.access(p,source.sessionId,'owner');if(session.ownerId!==p.userId)throw denied();
   if((await this.store.list<NativeDevice>('native-device')).some(d=>d.screenOnly&&d.publicKey===source.publicKey&&!d.revokedAt&&d.expiresAt>Date.now()))throw new AppError('DEVICE_EXISTS','This TV already has durable authorization.',409);
   if((await this.store.list<NativeDevice>('native-device')).filter(d=>d.ownerId===p.userId&&!d.revokedAt&&d.expiresAt>Date.now()).length>=30)throw new AppError('LIMIT_REACHED','Revoke an old native device before authorizing another.',429);
   const d:NativeDevice={id:id(),ownerId:p.userId,publicKey:source.publicKey,type:'tv',name:source.name,createdAt:now(),expiresAt:Date.now()+365*86400000,bootEnabled:source.bootEnabled,screenOnly:true,sessionId:source.sessionId,displayId:source.displayId,targetVersion:0};
   // The source key can claim only this approved replacement for ten minutes.
   await this.store.put('native-screen-claim',{id:source.id,deviceId:d.id,expiresAt:Date.now()+10*60000});
   await this.store.put('native-device',d);
   await this.service.accounts.audit('native.screen.authorized',{actorId:p.userId,sessionId:d.sessionId,details:{nativeDeviceId:d.id,sourceDeviceId:source.id,expiresAt:d.expiresAt}});
   return this.summary(d);
  });
 }
 async retargetScreen(p:AuthPrincipal,deviceId:string,raw:unknown){
  const a=z.strictObject({sessionId:identifier,displayId:identifier,expectedVersion:z.number().int().nonnegative(),confirm:z.literal(true)}).parse(raw);
  return this.store.atomic(async()=>{
   await this.service.fullAccount(p,'publish');await this.service.auth.requireFresh(p);
   if(!p.browserId)throw new AppError('FORBIDDEN','Use a current owner browser to retarget a screen.',403);
   // A deleted/ended old target must not prevent its owner choosing a new target.
   const d=await this.store.get<NativeDevice>('native-device',deviceId);
   if(!d||d.ownerId!==p.userId||!d.screenOnly||d.revokedAt||d.expiresAt<=Date.now())throw denied();
   if(d.targetVersion!==a.expectedVersion)throw new AppError('REVISION_CONFLICT','Screen target changed; refresh before trying again.',409);
   const target=await this.service.access(p,a.sessionId,'owner');if(target.ownerId!==p.userId)throw denied();
   await this.service.display(p,a.sessionId,a.displayId,'owner');
   const previous=d.sessionId!;d.sessionId=a.sessionId;d.displayId=a.displayId;d.targetVersion++;await this.store.put('native-device',d);
   await this.service.accounts.audit('native.screen.retargeted',{actorId:p.userId,sessionId:d.sessionId,details:{nativeDeviceId:d.id,targetVersion:d.targetVersion}});
   this.service.emit({type:'update',sessionId:previous});return this.summary(d);
  });
 }
 async challenge(raw:unknown){const a=z.strictObject({deviceId:identifier,purpose:purposes,digest:z.string().regex(/^[a-f0-9]{64}$/)}).parse(raw);return this.store.atomic(async()=>{
  await this.current(a.deviceId);const pending=await this.store.list<Challenge>('native-challenge');
  for(const c of pending)if(c.expiresAt<=Date.now())await this.store.delete('native-challenge',c.id);
  if(pending.filter(c=>c.deviceId===a.deviceId&&c.expiresAt>Date.now()).length>=10)throw new AppError('RATE_LIMIT','Too many pending device challenges.',429);
  const c:Challenge={id:id(),deviceId:a.deviceId,nonce:opaque(),purpose:a.purpose,digest:a.digest,expiresAt:Date.now()+60000};await this.store.put('native-challenge',c);return {challengeId:c.id,nonce:c.nonce,expiresAt:c.expiresAt};
 });}
 async prove(raw:unknown,response?:Response){
  const a=z.strictObject({deviceId:identifier,challengeId:identifier,signature:z.string().max(256),purpose:purposes,payload:z.record(z.string(),z.unknown())}).parse(raw);
  // Consumption commits before dispatch: a failed operation cannot resurrect its nonce.
  await this.store.atomic(async()=>{
   const d=await this.current(a.deviceId),c=await this.store.get<Challenge>('native-challenge',a.challengeId);
   if(!c||c.deviceId!==d.id||c.purpose!==a.purpose||c.expiresAt<=Date.now()||c.digest!==hash(JSON.stringify(a.payload)))throw denied();
   let valid=false;try{valid=verify('sha256',Buffer.from(nativeSigningText(c),'utf8'),createPublicKey({key:Buffer.from(d.publicKey,'base64'),type:'spki',format:'der'}),base64(a.signature,256));}catch{}
   if(!valid)throw denied();await this.store.delete('native-challenge',c.id);
  });
  return this.store.atomic(async()=>{
   const d=await this.current(a.deviceId),p=nativePrincipal(d);
   switch(a.purpose){
    case 'settings':{
     z.strictObject({}).parse(a.payload);
     const claim=await this.store.get<{id:string;deviceId:string;expiresAt:number}>('native-screen-claim',d.id);
     if(claim&&claim.expiresAt>Date.now()){
      const replacement=await this.current(claim.deviceId);
      if(!replacement.screenOnly||replacement.publicKey!==d.publicKey||replacement.ownerId!==d.ownerId)throw denied();
      return {...this.summary(d),replacementDeviceId:replacement.id,push:this.push.status()};
     }
     return {...this.summary(d),push:this.push.status()};
    }
    case 'set-settings':{const s=settingSchema.parse(a.payload);if(d.type!=='tv')throw new AppError('FORBIDDEN','Boot setting is TV-only.',403);d.bootEnabled=s.bootEnabled;await this.store.put('native-device',d);return this.summary(d);}
    case 'register-push':if(d.type!=='phone'||d.sessionId)throw new AppError('FORBIDDEN','Only owner phones register notifications.',403);return this.push.register(d,a.payload);
    case 'action':if(d.type!=='phone'||d.sessionId)throw new AppError('FORBIDDEN','Only owner phones answer notifications.',403);return this.push.action(p,a.payload);
    case 'share':if(d.type!=='phone'||d.sessionId)throw new AppError('FORBIDDEN','Only owner phones share content.',403);return this.share(p,a.payload);
    case 'bootstrap':{
     z.strictObject({}).parse(a.payload);if(!response)throw new AppError('NATIVE_HTTP_REQUIRED','Bootstrap requires an HTTP response.');
     const value=opaque(),expiresAt=Math.min(d.expiresAt,Date.now()+3600000);await this.store.put('native-view',{id:d.id,digest:hash(value),expiresAt});
     this.store.afterCommit(()=>response.cookie(this.cookieName,d.id+'.'+value,{httpOnly:true,secure:this.service.auth.secure,sameSite:'strict',path:'/',maxAge:expiresAt-Date.now()}));
     return {expiresAt,route:d.sessionId?'/view/'+d.sessionId+'/'+d.displayId:'/'};
    }
   }
  });
 }
 async viewer(req:Request){const value=req.cookies?.[this.cookieName];if(typeof value!=='string'||value.length>256)throw denied();const [deviceId,secret,...rest]=value.split('.');if(rest.length||!secret)throw denied();const v=await this.store.get<{digest:string;expiresAt:number}>('native-view',deviceId);if(!v||v.expiresAt<=Date.now()||v.digest!==hash(secret))throw denied();return {...nativePrincipal(await this.current(deviceId)),nativeViewExpiresAt:v.expiresAt};}
 async owner(req:Request){const {principal,session}=await this.service.auth.browser(req);if(!fullBrowser(session))throw new AppError('FORBIDDEN','Current owner browser sign-in is required.',403);if(req.method!=='GET')this.service.auth.csrf(req,session);return principal;}
 async revoke(ownerId:string,deviceId?:string){return this.store.atomic(async()=>{const list=deviceId?[await this.store.get<NativeDevice>('native-device',deviceId)]:await this.store.list<NativeDevice>('native-device');if(deviceId&&(!list[0]||list[0].ownerId!==ownerId))throw new AppError('NOT_FOUND','Device unavailable.',404);let count=0;for(const d of list)if(d&&d.ownerId===ownerId){d.revokedAt=Date.now();await this.store.put('native-device',d);await this.store.delete('native-registration',d.id);await this.store.delete('native-view',d.id);if(d.sessionId)this.service.emit({type:'update',sessionId:d.sessionId});await this.service.accounts.audit('native.device.revoked',{actorId:ownerId,sessionId:d.sessionId,details:{nativeDeviceId:d.id}});count++;}return {revoked:count};});}
 async share(p:NativeOwnerPrincipal,raw:unknown){
  const common={sessionId:identifier,displayId:identifier,revision:z.number().int().nonnegative(),requestId:identifier};
  const a=z.union([z.strictObject({...common,text:z.string().trim().min(1).max(16000)}),z.strictObject({...common,name:z.string(),mimeType:z.string(),base64:z.string()})]).parse(raw);
  if((await this.service.access(p,a.sessionId,'owner')).ownerId!==p.userId)throw new AppError('FORBIDDEN','Share into an owned session.',403);
  if(!('text' in a)){const {sessionId,displayId,...upload}=a;return this.service.sessionUploads.upload(p,sessionId,displayId,upload);}
  const display=await this.service.display(p,a.sessionId,a.displayId);this.service.assertRevision(a.revision,display.revision);
  const key=hash(p.nativeDeviceId+':'+a.sessionId+':'+a.requestId),digest=hash(JSON.stringify(a)),prior=await this.store.get<{digest:string;interactionId:string}>('native-share',key);
  if(prior){if(prior.digest!==digest)throw new AppError('REQUEST_ID_CONFLICT','Share request id already used.',409);return {interactionId:prior.interactionId};}
  const items=await this.store.list<{status:string;userId:string;createdAt:string}>('interaction',a.sessionId);if(items.filter(x=>x.status==='pending').length>=1000||items.filter(x=>x.userId===p.userId&&Date.parse(x.createdAt)>Date.now()-60000).length>=20)throw new AppError('RATE_LIMIT','Please wait before sharing more.',429);
  const interactionId=id();await this.store.put('interaction',{id:interactionId,sessionId:a.sessionId,displayId:a.displayId,revision:a.revision,actionId:'native.share',value:{text:a.text,untrusted:true,nativeDeviceId:p.nativeDeviceId},userId:p.userId,targetAgentId:display.targetAgentId,status:'pending',createdAt:now()});
  await this.store.put('native-share',{id:key,sessionId:a.sessionId,digest,interactionId});this.store.afterCommit(()=>this.service.emit({type:'update',sessionId:a.sessionId,displayId:a.displayId}));return {interactionId};
 }
}
export function mountNativeDevices(app:Express,native:NativeDevices){
 app.post('/api/native/enroll',async(req,res)=>{const {session}=await native.service.auth.browser(req);native.service.auth.csrf(req,session);res.status(201).json({data:await native.enroll(session,req.body)});});
 app.post('/api/native/devices/:id/authorize-screen',async(req,res)=>res.status(201).json({data:await native.authorizeScreen(await native.owner(req),String(req.params.id),req.body)}));
 app.patch('/api/native/devices/:id/target',async(req,res)=>res.json({data:await native.retargetScreen(await native.owner(req),String(req.params.id),req.body)}));
 app.get('/api/native/challenge',async(req,res)=>res.json({data:await native.challenge(req.query)}));
 app.post('/api/native/prove',async(req,res)=>res.json({data:await native.prove(req.body,res)}));
 app.get('/api/native/devices',async(req,res)=>{const p=await native.owner(req);res.json({data:{devices:(await native.store.list<NativeDevice>('native-device')).filter(d=>d.ownerId===p.userId).map(d=>native.summary(d)),push:native.push.status()}});});
 app.delete('/api/native/devices',async(req,res)=>res.json({data:await native.revoke((await native.owner(req)).userId)}));
 app.delete('/api/native/devices/:id',async(req,res)=>res.json({data:await native.revoke((await native.owner(req)).userId,String(req.params.id))}));
 app.patch('/api/native/devices/:id/settings',async(req,res)=>{const p=await native.owner(req),a=settingSchema.parse(req.body);res.json({data:await native.store.atomic(async()=>{const d=await native.current(String(req.params.id));if(d.ownerId!==p.userId||d.type!=='tv')throw new AppError('FORBIDDEN','An owned TV is required.',403);Object.assign(d,a);await native.store.put('native-device',d);return native.summary(d);})});});
}
