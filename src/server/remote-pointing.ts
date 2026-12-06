import {randomUUID} from 'node:crypto';
import {remoteMotionSchema,remoteGeometrySchema,type RemoteGeometry,type RemotePointer} from '../shared/remote-pointer.js';
import {pointingWriteSchema} from '../shared/pointing.js';
import type {KanvasService} from './domain.js';
import type {AuthPrincipal} from './auth.js';
import {hash} from './auth.js';
import {AppError} from './store.js';
import {displayedLeaf} from './engagement.js';
const colors=['#1971c2','#c92a2a','#5f3dc4','#087f5b','#9c5c00','#a61e4d'];
interface Receiver {tabId?:string;geometry?:RemoteGeometry;seenAt?:number;id:string;principal:AuthPrincipal;sessionId:string;displayId:string}
interface Pending {receiverId:string;principal:AuthPrincipal;sessionId:string;displayId:string;motion:RemotePointer;expires:number}
/** Bounded process memory only. Motion never enters the pointing queue or agent subscriptions. */
export class RemotePointing {
 private receivers=new Map<string,Receiver>();
 private pending=new Map<string,Pending>();
 private rates=new Map<string,{at:number;count:number;commits:number}>();
 constructor(private service:KanvasService){}
 private sameReceiver(a:AuthPrincipal,b:AuthPrincipal){return a.userId===b.userId&&(a.nativeDeviceId||b.nativeDeviceId?!!a.nativeDeviceId&&a.nativeDeviceId===b.nativeDeviceId&&a.nativeViewOnly===true&&b.nativeViewOnly===true&&a.nativeTargetVersion===b.nativeTargetVersion:!!a.browserId&&a.browserId===b.browserId);}
 /** Opaque per-stream receive capability, never remote-control initiation authority. */
 async authorizeNativeReceive(p:AuthPrincipal,s:string,d:string,receiverId:string){const r=this.receivers.get(receiverId);if(!p.nativeDeviceId||!p.nativeViewOnly||p.captureOnly||!r||r.sessionId!==s||r.displayId!==d||!this.sameReceiver(p,r.principal))throw new AppError('FORBIDDEN','Only this native display receiver may reply.',403);await this.service.display(p,s,d);await this.service.display(r.principal,s,d);}

 register(p:AuthPrincipal,s:string,d:string,tabId?:string){if(!(p.browserId||p.nativeDeviceId&&p.nativeViewOnly)||p.captureOnly||this.receivers.size>=512)return;const id=randomUUID();this.receivers.set(id,{id,principal:{...p},sessionId:s,displayId:d,tabId});return{id,close:()=>{this.receivers.delete(id);for(const [key,v]of this.pending)if(v.receiverId===id)this.pending.delete(key);}};}
 async geometry(p:AuthPrincipal,s:string,d:string,id:string,raw?:unknown){const target=await this.service.display(p,s,d),r=this.receivers.get(id);if(!r||r.sessionId!==s||r.displayId!==d){if(raw===undefined){await this.eligible(p,s,d);return{geometry:null,disconnected:true};}throw new AppError('NOT_FOUND','Target screen disconnected.',404);}await this.service.display(r.principal,s,d);if(raw!==undefined){if(!this.sameReceiver(p,r.principal)||p.captureOnly)throw new AppError('FORBIDDEN','Only the receiving screen can report its geometry.',403);const g=remoteGeometrySchema.parse(raw);this.service.assertRevision(g.revision,target.revision);r.geometry=g;r.seenAt=Date.now();return{recorded:true};}await this.eligible(p,s,d);return{geometry:r.geometry?.revision===target.revision&&Date.now()-(r.seenAt??0)<4000?r.geometry:null};}
 envelope(data:unknown,receiverId?:string){const m=data as RemotePointer;const pending=m.requestId?this.pending.get(m.requestId):undefined;const {requestId,receiverId:_receiver,...motion}=m;return pending?.receiverId===receiverId?{...motion,requestId,receiverId}:motion;}
 private async eligible(p:AuthPrincipal,s:string,d:string){const display=await this.service.display(p,s,d),state=await this.service.pointing.read(p,{sessionId:s,displayId:d});if(!state.canPoint)throw new AppError('FORBIDDEN','This browser cannot point here.',403);if(display.lockdown)throw new AppError('FORBIDDEN','Remote pointing is not available in a kiosk.',403);return display;}
 private prune(){const now=Date.now();for(const [k,v]of this.pending)if(v.expires<now)this.pending.delete(k);for(const [k,v]of this.rates)if(now-v.at>2000)this.rates.delete(k);}
 async authorizeControl(p:AuthPrincipal,s:string,d:string,receiverId:string,controller?:{browserId:string;tabId:string}){await this.eligible(p,s,d);const r=this.receivers.get(receiverId);if(!r||r.sessionId!==s||r.displayId!==d)throw new AppError('TARGET_UNAVAILABLE','Choose a currently connected receiving screen.',409);if(this.isController(r,controller))throw new AppError('TARGET_UNAVAILABLE','Choose a different receiving window from the phone controller.',409);await this.service.display(r.principal,s,d);if(r.principal.captureOnly)throw new AppError('FORBIDDEN','Capture cannot receive pointer control.',403);}
 /** Names are metadata, never authority; resolve them from authenticated registration. */
 private async identity(r:Receiver,viewer:AuthPrincipal){
  const window=viewer.userId===r.principal.userId&&!viewer.scopedSessionId&&!viewer.scopedDisplayId&&!viewer.pairingId?await this.service.devices.windows.forTab(r.principal,r.tabId):undefined;
  if(window){const device=await this.service.store.get<{name:string}>('registered-device',window.deviceId);return {name:[device?.name,window.name].filter(Boolean).join(' · '),deviceId:window.deviceId,deviceName:device?.name,windowId:window.id,windowName:window.name};}
  return {name:(r.principal.scopedDisplayId?'Paired screen':'Signed-in screen')+' · '+r.id.slice(0,8)};
 }
 private isController(r:Receiver,controller?:{browserId:string;tabId:string}){return !!controller&&r.principal.browserId===controller.browserId&&r.tabId===controller.tabId;}
 async operationTargets(p:AuthPrincipal,s:string,controller?:{browserId:string;tabId:string}){await this.service.fullAccount(p);await this.service.access(p,s);const targets=[];for(const r of this.receivers.values()){if(r.sessionId!==s||this.isController(r,controller))continue;try{const d=await this.service.display(p,s,r.displayId);await this.service.display(r.principal,s,r.displayId);if(!r.principal.captureOnly)targets.push({displayId:d.id,displayName:d.name,receiverId:r.id,...await this.identity(r,p)});}catch{/* Never disclose inaccessible screens. */}}return {targets};}
 async targets(p:AuthPrincipal,s:string,tabId?:string){await this.service.access(p,s);const controller=p.browserId&&tabId?{browserId:p.browserId,tabId}:undefined,rows=await this.service.store.list<{id:string}>('display',s),targets=[];for(const row of rows){try{const d=await this.eligible(p,s,row.id);const receivers=[];for(const r of this.receivers.values()){if(r.sessionId!==s||r.displayId!==d.id||this.isController(r,controller))continue;try{await this.service.display(r.principal,s,d.id);if(r.principal.captureOnly)continue;receivers.push({id:r.id,...await this.identity(r,p)});}catch{this.receivers.delete(r.id);}}targets.push({id:d.id,name:d.name,receivers});}catch{/* No inaccessible targets. */}}return{targets};}
 async move(p:AuthPrincipal,s:string,d:string,raw:unknown){const a=remoteMotionSchema.parse(raw),display=await this.eligible(p,s,d);this.service.assertRevision(a.revision,display.revision);const leaf=displayedLeaf(display.view);if(!leaf||['website','iframe','html','web','video'].includes(leaf.template))throw new AppError('POINTING_UNSUPPORTED','This surface does not expose a pointing target.',409);
 this.prune();const id=hash('remote:'+s+':'+p.browserId),key=id+':'+s,now=Date.now();let rate=this.rates.get(key);if(!rate||now-rate.at>=1000){if(!rate&&this.rates.size>=512)throw new AppError('LIMIT_REACHED','Pointer capacity is busy.',429);rate={at:now,count:0,commits:0};this.rates.set(key,rate);}if(++rate.count>40||(a.action==='tap'||a.action==='pin')&&++rate.commits>6)throw new AppError('RATE_LIMITED','Pointing too quickly. Pause briefly.',429);
 const commit=a.action==='tap'||a.action==='pin';if(commit&&this.pending.size>=256)throw new AppError('LIMIT_REACHED','Pointer capacity is busy.',429);
 const receiver=commit?this.receivers.get(a.receiverId??''):undefined;if(commit&&(!receiver||receiver.sessionId!==s||receiver.displayId!==d))throw new AppError('TARGET_UNAVAILABLE','Choose a currently connected target screen.',409);
 const motion:RemotePointer={...a,id,color:colors[parseInt(hash(id).slice(0,8),16)%colors.length],receivedAt:now,...(commit?{requestId:randomUUID()}:{})};
 if(motion.requestId)this.pending.set(motion.requestId,{receiverId:receiver!.id,principal:{...p},sessionId:s,displayId:d,motion,expires:now+3000});
 this.service.emit({type:'remote-pointer',sessionId:s,displayId:d,data:motion});return{accepted:true,receivedAt:now};}
 async resolve(p:AuthPrincipal,s:string,d:string,id:string,raw:unknown){
 const object=raw as Record<string,unknown>,{receiverId,...body}=object;const data=pointingWriteSchema.parse(body),target=await this.service.display(p,s,d);this.prune();const pending=this.pending.get(id),receiver=typeof receiverId==='string'?this.receivers.get(receiverId):undefined;
 if(!pending||pending.sessionId!==s||pending.displayId!==d)throw new AppError('NOT_FOUND','This pointer commit expired or was already resolved.',404);
 if(!receiver||receiver.id!==pending.receiverId||!this.sameReceiver(p,receiver.principal)||p.captureOnly)throw new AppError('FORBIDDEN','Only the selected receiving screen may resolve this gesture.',403);
 await this.service.display(receiver.principal,s,d);await this.eligible(pending.principal,s,d);this.service.assertRevision(pending.motion.revision,target.revision);this.service.assertRevision(data.revision,target.revision);
 if(!data.anchor)throw new AppError('INVALID_INPUT','Resolve a semantic target or coordinate.',400);
 // Compare-and-consume after all awaits: simultaneous viewers cannot both win.
 if(this.pending.get(id)!==pending||!this.receivers.has(receiver.id))throw new AppError('NOT_FOUND','This pointer commit was already resolved or disconnected.',404);
 this.pending.delete(id);return this.service.pointing.write(pending.principal,s,d,{...data,pinned:pending.motion.action==='pin',point:{x:pending.motion.x,y:pending.motion.y}},pending.principal.browserId,hash(receiver.id));
 }
}
