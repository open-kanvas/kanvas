import { z } from 'zod';
import type { KanvasService } from './domain.js';
import { type AuthPrincipal } from './auth.js';
import { AppError, id, now, required, type Store } from './store.js';
import type { SessionRecord } from '../shared/types.js';
const identifier=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const archiveListSchema=z.object({sessionId:identifier.optional()}).strict();
const archiveTargetFields={resource:z.enum(['session','display','view']),sessionId:identifier,targetId:identifier.optional(),targetIds:z.array(identifier).min(1).max(100).refine(ids=>new Set(ids).size===ids.length).optional()};
export const archiveCreateSchema=z.strictObject(archiveTargetFields);
export const archiveRestoreSchema=z.strictObject(archiveTargetFields);
export const archiveDeleteSchema=z.strictObject(archiveTargetFields);
type ArchiveMutation=z.infer<typeof archiveCreateSchema>&{action:'archive'|'restore'|'delete'};
interface Target {id:string;sessionId?:string;name?:string;view?:unknown;revision?:number;displayId?:string;archivedAt?:string}
/** Archive is reversible and retained indefinitely. Only explicit owner approval can purge. */
export class Archive {
 constructor(readonly service:KanvasService){}
 /** Startup-only compatibility migration. No content, report or audit row is removed. */
 async migrateEnded(){return migrateEndedSessions(this.service.store,this.service.monitoring,this.service.accounts);}
 private kind(resource:string){return resource==='view'?'display-history':resource;}
 private async owner(p:AuthPrincipal,sessionId:string){
   await this.service.fullAccount(p,'publish');await this.service.auth.assertCurrent(p,'publish',sessionId);
   const session=required(await this.service.store.get<SessionRecord>('session',sessionId,true));
   if(session.ownerId!==p.userId)throw new AppError('NOT_FOUND','Only the session owner can manage its archive.',404);return session;
 }
 async list(p:AuthPrincipal,raw:unknown){
   const a=archiveListSchema.parse(raw);await this.service.fullAccount(p);
   const sessions=(await this.service.store.list<SessionRecord&{archivedAt?:string}>('session',undefined,true)).filter(s=>s.ownerId===p.userId&&(!a.sessionId||s.id===a.sessionId));
   const items=[];
   for(const session of sessions){try{await this.service.auth.assertCurrent(p,'read',session.id);}catch{continue;}
     if(session.archivedAt)items.push({resource:'session',sessionId:session.id,targetId:session.id,name:session.name,archivedAt:session.archivedAt});
     for(const resource of ['display','view'] as const)for(const target of await this.service.store.list<Target>(this.kind(resource),session.id,true))if(target.archivedAt)items.push({resource,sessionId:session.id,targetId:target.id,name:target.name,revision:target.revision,archivedAt:target.archivedAt});
   }
   return {items,retention:'Archived items are kept indefinitely. Archived sessions count toward the stored-session quota, not active slots; archived views still count toward the owner’s view quota. Restore explicitly; permanent deletion requires the item to be archived first.'};
 }
 async create(p:AuthPrincipal,raw:unknown){return this.mutate(p,{...archiveCreateSchema.parse(raw),action:'archive'});}
 async restore(p:AuthPrincipal,raw:unknown){return this.mutate(p,{...archiveRestoreSchema.parse(raw),action:'restore'});}
 async delete(p:AuthPrincipal,raw:unknown){return this.mutate(p,{...archiveDeleteSchema.parse(raw),action:'delete'});}
 private async mutate(p:AuthPrincipal,a:ArchiveMutation){return this.service.store.atomic(async()=>this.service.store.transaction(async()=>{
   const store=this.service.store;
   await this.owner(p,a.sessionId);
   if(a.resource==='session'&&a.targetId&&a.targetId!==a.sessionId)throw new AppError('INVALID_TARGET','For a session, targetId must match sessionId.');
   if(a.targetIds && (a.targetId || a.resource!=='view'))throw new AppError('INVALID_TARGET','Use targetIds only for a batch of retained views, without targetId.');
   const targetIds=a.targetIds?[...a.targetIds].sort():[a.resource==='session'?a.sessionId:required(a.targetId,'Choose a display or retained view ID.')],targetId=targetIds[0],kind=this.kind(a.resource);
   const targets:Target[]=[];
   for(const key of targetIds){
     const item=required(await store.get<Target>(kind,key,true));
     if(a.resource!=='session'&&item.sessionId!==a.sessionId)throw new AppError('NOT_FOUND','The target is not in this session.',404);
     targets.push(item);
   }
   const target=targets[0];
   const selection=a.targetIds?{targetIds}:{targetId};
   if(a.action==='delete'){
     // Validate the entire batch under the same serialized transaction used by restore.
     if(targets.some(item=>!item.archivedAt))throw new AppError('ARCHIVE_FIRST','Archive every selected item first. Permanent delete never archives implicitly.',409);
     if(a.resource==='session')await this.service.monitoring.cancelSession(a.sessionId);
     for(const item of targets)await this.remove(p,a.resource,a.sessionId,item);
     await this.service.accounts.audit('archive.permanently-deleted',{actorId:p.userId,sessionId:a.sessionId,details:{resource:a.resource,targetId:targetIds.join(',')}});
     this.service.emit({type:a.resource==='session'?'ended':'display',sessionId:a.sessionId,...(a.resource==='display'?{displayId:targetId}:{})});
     return {deleted:true,resource:a.resource,...selection,recoverable:false};
   }
   if(a.resource==='session'&&a.action==='archive')await this.service.monitoring.cancelSession(a.sessionId);
   for(const target of targets){
   if(a.action==='archive'){
     if(!target.archivedAt){
       if(a.resource==='view')await this.detachView(p,a.sessionId,target);
       target.archivedAt=now();await store.put(kind,target);
     }
   }else{
     // Restoring a session takes a slot again, exactly like creating one.
     if(a.resource==='session'&&target.archivedAt)await this.service.assertSessionSlot((target as unknown as {ownerId:string}).ownerId);
     delete target.archivedAt;await store.put(kind,target);
     if(a.resource==='view'){
       const timeline=await store.get<{id:string;sessionId:string;entries:string[];cursor:number}>('display-timeline',target.displayId!,true);
       if(timeline&&!timeline.entries.includes(target.id)){timeline.entries.push(target.id);await store.put('display-timeline',timeline);}
     }
   }
   }
   this.service.emit({type:a.resource==='session'&&a.action==='archive'?'ended':'display',sessionId:a.sessionId,...(a.resource==='display'?{displayId:targetId}:{})});
   await this.service.accounts.audit(`archive.${a.action}`,{actorId:p.userId,sessionId:a.sessionId,details:{resource:a.resource,targetId:targetIds.join(',')}});
   return {resource:a.resource,...selection,archived:a.action==='archive',recoverable:true};
 }));}
 private async detachView(p:AuthPrincipal,sessionId:string,target:Target){
   const store=this.service.store,display=await store.get<Awaited<ReturnType<KanvasService['display']>>>('display',target.displayId!,true);
   const before=await store.get<{entries:string[];cursor:number}>('display-timeline',target.displayId!,true);
   const current=before?before.entries[before.cursor]===target.id:display?.revision===target.revision;
   if(display&&current&&display.view){
     // The caller already proved ownership, including archived parent resources.
     // Normal clear() excludes archived parents; clear the retained display atomically here.
     const historical=display;
     historical.view=null;delete historical.blankMode;historical.revision++;historical.generation++;historical.interactionEpoch=id();delete historical.targetAgentId;
     historical.updatedAt=now();historical.delivery={revision:historical.revision,status:'pending',updatedAt:now()};
     await store.put('display',historical);await this.service.history.record(historical,'archive');
     this.service.emit({type:'display',sessionId,displayId:historical.id,revision:historical.revision});
   }
   const timeline=await store.get<{id:string;sessionId:string;entries:string[];cursor:number}>('display-timeline',target.displayId!,true);
   if(timeline){const current=timeline.entries[timeline.cursor];timeline.entries=timeline.entries.filter(key=>key!==target.id);timeline.cursor=Math.max(0,timeline.entries.indexOf(current));await store.put('display-timeline',timeline);}
 }
 private async remove(p:AuthPrincipal,resource:string,sessionId:string,target:Target){
   const store=this.service.store;
   if(resource==='session'){
     for(const asset of await store.list<{id:string}>('asset',sessionId,true))await store.db.prepare('DELETE FROM assets WHERE id=?').run(asset.id);
     await store.db.prepare('DELETE FROM members WHERE session_id=?').run(sessionId);await store.db.prepare('DELETE FROM requests WHERE session_id=?').run(sessionId);
     await store.db.prepare('DELETE FROM documents WHERE session_id=?').run(sessionId);await store.delete('session',sessionId);
   }else if(resource==='display'){
     for(const row of await store.query<{kind:string;id:string;value:string}>('SELECT kind,id,value FROM documents WHERE session_id=$1',[sessionId]).then(r=>r.rows)){
       const value=JSON.parse(row.value);if(value.displayId===target.id||['display','display-timeline'].includes(row.kind)&&row.id===target.id)await store.delete(row.kind,row.id);
     }
   }else{await store.delete('display-history',target.id);}
 }
}

/** Exact-field migration shared by startup and the guarded timer-free prestart runner. */
export async function migrateEndedSessions(store:Store,monitoring:Pick<KanvasService['monitoring'],'cancelSession'>,accounts:Pick<KanvasService['accounts'],'audit'>){
 return store.atomic(async()=>store.transaction(async()=>{
  let migrated=0;
  // Do not use normal compatibility reads: they intentionally hide retired config fields.
  const rows=await store.query<{value:string}>('SELECT value FROM documents WHERE kind=$1 ORDER BY rowid',['session']);
  for(const row of rows.rows){const session=JSON.parse(row.value) as SessionRecord;if(!session.endedAt)continue;
   session.legacyEndedAt??=session.endedAt;session.archivedAt??=session.endedAt;delete session.endedAt;
   await store.put('session',session);await monitoring.cancelSession(session.id);
   await accounts.audit('session.ended-migrated-to-archive',{sessionId:session.id,details:{legacyEndedAt:session.legacyEndedAt}});migrated++;
  }
  return {migrated};
 }));
}
