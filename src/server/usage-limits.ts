import { AppError, type Store } from './store.js';
import type { SessionRecord } from '../shared/types.js';
/** Extensible database quota label, NEVER service-administrator authorization. */
export type AccountTier = string;
interface TierRow { id:string; session_limit:number|null; views_per_session_limit:number|null }
async function tierDefaults(store:Store,userId:string):Promise<TierRow>{
 const record=await store.get<{tier?:unknown}>('account-tier',userId);
 const requested=typeof record?.tier==='string'?record.tier:'trial';
 const rows=(await store.query<TierRow>("SELECT id,session_limit,views_per_session_limit FROM account_tiers WHERE id=$1 OR id='trial'",[requested])).rows;
 const tier=rows.find(row=>row.id===requested)??rows.find(row=>row.id==='trial');
 if(!tier)throw new AppError('QUOTA_CONFIGURATION_UNAVAILABLE','Account usage limits are unavailable. Contact the service operator.',503);
 return tier;
}
export async function accountTier(store:Store,userId:string):Promise<AccountTier>{return (await tierDefaults(store,userId)).id;}
/** NULL override inherits; -1 override explicitly means unlimited; zero denies new
 * allocations without deleting anything. Defaults use SQL NULL for unlimited. */
export async function accountUsageLimits(store:Store,userId:string){
 return store.snapshot(async()=>{
  const tier=await tierDefaults(store,userId);
  const override=(await store.query<{session_limit:number|null;views_per_session_limit:number|null}>('SELECT session_limit,views_per_session_limit FROM account_usage_overrides WHERE user_id=$1',[userId])).rows[0];
  const resolve=(value:number|null|undefined,fallback:number|null)=>value===-1?Infinity:value??fallback??Infinity;
  return {tier:tier.id,sessions:resolve(override?.session_limit,tier.session_limit),views:resolve(override?.views_per_session_limit,tier.views_per_session_limit)};
 });
}
export async function sessionUsageLimits(store:Store,sessionId:string){
 const session=await store.get<SessionRecord>('session',sessionId,true);
 if(!session)throw new AppError('NOT_FOUND','This session is unavailable.',404);
 return accountUsageLimits(store,session.ownerId);
}

/** Where a higher limit is requested until paid plans exist. Configuration, not copy. */
export const limitContact=()=>process.env.KANVAS_LIMIT_CONTACT?.trim()||'kanvas@open-kanvas.ai';
/** Archived sessions do not use a slot, but storage is still bounded: this many
 * times the session limit may be stored in total, archived ones included. */
export const STORED_SESSION_FACTOR=5;
export type LimitCode='SESSION_LIMIT_REACHED'|'SESSION_STORAGE_LIMIT_REACHED'|'VIEW_LIMIT_REACHED';
export interface LimitDetails {code:LimitCode;limit:number;used:number;resource:'sessions'|'storedSessions'|'views';tier:string;whatYouCanDo:string[];contact:string;paidPlans:false}
/** One honest sentence set per limit. The numbers come from the same values
 * that enforce the limit; when paid plans ship only the last sentence changes. */
export function limitMessage(code:LimitCode,limit:number,tier='trial'):string{
 const more=`Need more? Paid plans aren't available yet. Email ${limitContact()} to request a higher limit.`;
 if(code==='SESSION_LIMIT_REACHED')return `You've reached the ${tier} tier limit of ${limit} sessions on this account, so a new session can't be created. You can keep using your existing sessions, or archive one you no longer need to free up a slot. ${more}`;
 if(code==='SESSION_STORAGE_LIMIT_REACHED')return `You've reached the ${tier} tier limit of ${limit} stored sessions on this account, counting archived ones, so a new session can't be created. You can keep using your existing sessions, or permanently delete an archived session you no longer need to free up space. ${more}`;
 return `You've reached the ${tier} tier limit of ${limit} views in this session, so a new view can't be added. Everything already shown stays available. You can permanently delete views you no longer need, or continue in a new session. ${more}`;
}

/** Capture count is a plan quota, unlike byte budgets, concurrency or rate limits. */
export async function sessionCaptureLimit(store:Store,sessionId:string):Promise<number>{
 const {tier}=await sessionUsageLimits(store,sessionId);
 return tier==='admin'?Infinity:tier==='free'?1000:100;
}
