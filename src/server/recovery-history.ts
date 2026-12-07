import {z} from 'zod';
import type {KanvasService} from './domain.js';
import type {AuthPrincipal} from './auth.js';
import type {Definition} from './mcp/canonical.js';
import {AppError} from './store.js';
import {hash} from './auth.js';

/** Explicit allowlist: never capture credentials, raw requests or telemetry. */
import {RECOVERY_KINDS} from './recovery-kinds.js';
export interface RecoveryRecord {id:string; targetKind:string; targetId:string; value:Record<string,unknown>; recordedAt:string}
const id=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const schema=z.strictObject({kind:z.enum(RECOVERY_KINDS),targetId:id.optional(),scope:z.enum(['user','session','team','organization']).optional(),beforeId:z.string().max(128).optional(),limit:z.number().int().min(1).max(10).default(3)});
export const recoveryTools:readonly Definition[]=[{
 name:'kanvas.history.read',domain:'history',requiredScope:'read',readOnly:true,
 summary:'Read retained settings or guidance versions when recovering an earlier authorized value.',
 description:'Owner/admin-only settings and guidance history, newest first, three entries by default. Current authorization is rechecked on every read. Draft history is private to its author. Use nextCursor as beforeId. Reapply selected fields with the existing write operation and current revision; history never grants restore or access authority. No pre-upgrade overwritten values are reconstructed.',
 schema,discovery:{group:'sessions',hint:'Read prior settings/guidance values; reapply through the normal authorized operation.',examples:[{kind:'preferences'}]},searchAliases:['kanvas.history.read']
}];
export async function readRecoveryHistory(service:KanvasService,p:AuthPrincipal,raw:unknown){
 return service.store.atomic(async()=>{
 const a=schema.parse(raw);await service.fullAccount(p,'read');
 const sessionOwner=async(id:string)=>{const session=await service.access(p,id);if(session.ownerId!==p.userId)throw new AppError('NOT_FOUND','Session history unavailable.',404);};
 const groupAdmin=async(id:string)=>{const group=await service.accounts.group(p,id),member=await service.accounts.member(id,p.userId);if(!member||member.role==='member')throw new AppError('NOT_FOUND','Group history unavailable.',404);return group;};
 let key:string;
 if(a.kind==='decision-settings'||a.kind==='decision-policy'){
  await service.accounts.account(p);
  if(a.scope)throw new AppError('INVALID_ARGUMENT','Decision history needs no scope.');
  key=a.kind==='decision-settings'?p.userId:a.targetId??'';
  if(a.kind==='decision-settings'&&a.targetId)throw new AppError('INVALID_ARGUMENT','Decision settings need no targetId.');
  if(a.kind==='decision-policy'&&(!key||(await service.store.get<{ownerId:string}>('decision-policy',key))?.ownerId!==p.userId))throw new AppError('NOT_FOUND','Policy unavailable.',404);
 }else if(a.kind==='preferences'){
  if(a.targetId||a.scope)throw new AppError('INVALID_ARGUMENT','Personal preferences need no target or scope.');
  await service.accounts.account(p);key=p.userId;
 }else if(a.kind==='guidance-library'){
  if(!a.targetId||a.scope)throw new AppError('INVALID_ARGUMENT','Choose a personal prompt targetId.');
  await service.accounts.account(p);key=hash(p.userId+':'+a.targetId);
  if(!await service.store.get(a.kind,key))throw new AppError('NOT_FOUND','Saved prompt unavailable.',404);
 }else if(a.kind==='agent-guidance'||a.kind==='agent-guidance-draft'){
  const scope=a.scope??'user';
  if(scope==='user'){if(a.targetId)throw new AppError('INVALID_ARGUMENT','User guidance needs no targetId.');await service.accounts.account(p);key='user:'+p.userId;}
  else {if(!a.targetId)throw new AppError('INVALID_ARGUMENT','Choose a targetId.');
   if(scope==='session')await sessionOwner(a.targetId);
   else {const g=await groupAdmin(a.targetId);if(g.kind!==scope)throw new AppError('NOT_FOUND','Scope unavailable.',404);}
   key=scope+':'+a.targetId;
  }
  if(a.kind==='agent-guidance-draft')key=hash(p.userId+':'+key);
 }else{
  if(!a.targetId||a.scope)throw new AppError('INVALID_ARGUMENT','Choose a targetId without scope.');key=a.targetId;
  if(a.kind==='group')await groupAdmin(key);else await sessionOwner(key);
 }
 // Query only this authorized target and cap returned rows/bytes (not a full-history scan in application memory).
 const rows=await service.store.db.prepare("SELECT value FROM documents WHERE kind='recovery-history' AND value::jsonb->>'targetKind'=? AND value::jsonb->>'targetId'=? AND (?::text IS NULL OR id<?) ORDER BY id DESC LIMIT ?").all(a.kind,key,a.beforeId??null,a.beforeId??null,a.limit+1);
 const records=rows.map(r=>JSON.parse(r.value) as RecoveryRecord),entries=records.slice(0,a.limit);
 while(entries.length>1&&Buffer.byteLength(JSON.stringify(entries))>32000)entries.pop();
 return {kind:a.kind,entries,...(records.length>entries.length?{nextCursor:entries.at(-1)!.id}:{}),recovery:'Reapply the selected value through its normal write operation using current authorization and revision. History is not an automatic undo; external effects and deleted referenced assets are not restored.'};
 });
}
