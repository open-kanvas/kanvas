import {z} from 'zod';
import type {Definition} from './mcp/canonical.js';
import type {KanvasService} from './domain.js';
import type {AuthPrincipal} from './auth.js';
import {hash} from './auth.js';
import {AppError,now} from './store.js';
import type {DisplayRecord} from '../shared/types.js';
const id=z.string().min(1).max(128),unit=z.number().finite().min(0).max(1);
export const pictureReadSchema=z.object({sessionId:id,displayId:id}).strict();
export const pictureUpdateSchema=pictureReadSchema.extend({requestId:id,expectedVersion:z.number().int().nonnegative().optional(),sourceDisplayId:id.nullable().optional(),position:z.enum(['top-left','top-right','bottom-left','bottom-right','left','right','top','bottom']).optional(),size:z.enum(['small','medium','large']).optional(),x:unit.optional(),y:unit.optional(),width:z.number().finite().min(.08).max(.95).optional()}).strict();
export const pictureTools:readonly Definition[]=[
 {name:'kanvas.display.pip.read',summary:'Read the live display floating over a host display when checking its picture in picture state.',description:'Read the host display picture-in-picture settings without changing content or history.',schema:pictureReadSchema,readOnly:true,domain:'display',requiredScope:'read',searchAliases:['picture in picture','pip'],discovery:{group:'displays',hint:'Read the host display inset relationship and settings version.',examples:[{sessionId:'session-id',displayId:'display-id'}]}},
 {name:'kanvas.display.pip.update',summary:'Start, move, resize or remove picture in picture when arranging a live inset on a display.',description:'One live display-only inset from the same session. Set sourceDisplayId to attach, null to remove; omit it to move/resize. Named corners/sides and small/medium/large sizes, or x/y/width fractions. Height follows source aspect ratio and fits the screen. Settings survive host publishing/history and create no view history. No nesting, loops or cross-session sources. Use normal operations on the source to update content.',schema:pictureUpdateSchema,idempotent:true,domain:'display',requiredScope:'publish',searchAliases:['picture in picture','pip','inset'],discovery:{group:'displays',hint:'Attach a same-session source display; null removes. Display-only, no direct inset interaction.',examples:[{sessionId:'session-id',displayId:'host-display',sourceDisplayId:'source-display',position:'bottom-right',size:'small',requestId:'new-request'}]}}
];
export async function readPicture(service:KanvasService,p:AuthPrincipal,raw:unknown){const a=pictureReadSchema.parse(raw),host=await service.display(p,a.sessionId,a.displayId);return {version:host.pictureInPictureVersion??0,pictureInPicture:host.pictureInPicture??null};}
export async function updatePicture(service:KanvasService,p:AuthPrincipal,raw:unknown){
 const a=pictureUpdateSchema.parse(raw);await service.fullAccount(p,'publish');
 return service.store.atomic(async()=>{
  const host=await service.display(p,a.sessionId,a.displayId,'editor'),key=hash([p.tokenId??p.browserId??p.userId,a.sessionId,a.requestId].join(':')),digest=hash(JSON.stringify(a));
  const prior=await service.store.get<{id:string;digest:string;result:unknown}>('picture-receipt',key);
  if(prior){if(prior.digest!==digest)throw new AppError('REQUEST_ID_CONFLICT','Picture in picture request was already used with different input.',409);return prior.result;}
  service.assertRevision(a.expectedVersion,host.pictureInPictureVersion??0);
  if(host.held)throw new AppError('DISPLAY_HELD','Release the host hold before changing picture in picture.',409);
  const sourceId=a.sourceDisplayId===undefined?host.pictureInPicture?.sourceDisplayId:a.sourceDisplayId;
  if(sourceId){
   const source=await service.display(p,a.sessionId,sourceId);
   const displays=await service.store.list<DisplayRecord>('display',a.sessionId);
   if(source.id===host.id||source.pictureInPicture||displays.some(d=>d.pictureInPicture?.sourceDisplayId===host.id))throw new AppError('INVALID_ARGUMENT','Picture in picture cannot nest or form a cycle.',400);
   const old=host.pictureInPicture;
   host.pictureInPicture={sourceDisplayId:sourceId,position:a.position??old?.position??'bottom-right',width:a.width??(a.size?{small:.22,medium:.32,large:.45}[a.size]:old?.width??.22),...(a.position?{}:{...(old?.x!==undefined?{x:old.x}:{}),...(old?.y!==undefined?{y:old.y}:{})}),...(a.x!==undefined?{x:a.x}:{}),...(a.y!==undefined?{y:a.y}:{})};
  }else delete host.pictureInPicture;
  host.pictureInPictureVersion=(host.pictureInPictureVersion??0)+1;host.updatedAt=now();
  const result={version:host.pictureInPictureVersion,pictureInPicture:host.pictureInPicture??null};
  await service.store.transaction(async()=>{await service.store.put('display',host);await service.store.put('picture-receipt',{id:key,sessionId:a.sessionId,digest,result,createdAt:now()});await service.accounts.audit('display.picture-in-picture',{actorId:p.userId,sessionId:a.sessionId,displayId:host.id});});
  service.emit({type:'display',sessionId:a.sessionId,displayId:host.id,revision:host.revision});return result;
 });
}
/** The authorized host relationship is the only way a display-scoped receiver
 * can read the inset. No arbitrary source ID or recursive relationship is read. */
export async function attachedPictureSource(service:KanvasService,p:AuthPrincipal,sessionId:string,displayId:string){
 const host=await service.display(p,sessionId,displayId);if(p.captureOnly||!host.pictureInPicture)return null;
 const source=await service.store.get<DisplayRecord>('display',host.pictureInPicture.sourceDisplayId);
 if(!source||source.sessionId!==sessionId||(source as {archivedAt?:string}).archivedAt||source.pictureInPicture)return null;
 return {host,source};
}
export async function pictureContent(service:KanvasService,p:AuthPrincipal,sessionId:string,displayId:string){
 const attached=await attachedPictureSource(service,p,sessionId,displayId);if(!attached)return null;const {host,source}=attached;
 return {settings:host.pictureInPicture,source:{id:source.id,name:source.name,view:source.view,revision:source.revision,width:source.width,height:source.height,videoCommand:host.held?undefined:await service.video.pending(source,true)},serverNow:now(),config:(await service.access(p,sessionId)).config};
}

/** A receiver acknowledges only its currently attached source, never an arbitrary display. */
export async function acknowledgePictureVideo(service:KanvasService,p:AuthPrincipal,sessionId:string,displayId:string,sourceDisplayId:string,commandId:string,raw:unknown){
 return service.store.atomic(async()=>{
  const attached=await attachedPictureSource(service,p,sessionId,displayId);
  if(!attached||attached.source.id!==sourceDisplayId)throw new AppError('NOT_FOUND','This inset is no longer attached.',404);
  if(attached.host.held||attached.source.held)throw new AppError('DISPLAY_HELD','Release the display hold before controlling playback.',409);
  const result=await service.video.acknowledge(attached.source,commandId,raw);
  service.emit({type:'update',sessionId,displayId});
  return result;
 });
}
