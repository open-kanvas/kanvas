import webpush from 'web-push';
import type {KanvasService} from './domain.js';
import {fullBrowser,type BrowserSession} from './auth.js';
import {safePushEndpoint,type PushOptions} from './push.js';
import {decisionSettingsSchema,mergeDecisionSettings,effectiveDelivery,type DecisionItem,type DecisionPolicy} from '../shared/decisions.js';
import type {SessionRecord} from '../shared/types.js';
interface Delivery {id:string;sessionId:string;ownerId:string;recipientId:string;recipientName:string;requestedBy:DecisionItem['creator'];at:number;status:'sending'|'accepted'|'listed'|'undeliverable';reason:string;accepted:number}
interface Target {id:string;ownerId:string;browserId:string;subscription:{endpoint:string;keys:{p256dh:string;auth:string}}}
/** Delivery to an existing member. Current owner selection authorizes only actually escalated items, never session ownership or owner action tokens. */
export async function deliverPersonEscalation(s:KanvasService,options:PushOptions|undefined,input:DecisionItem){
 const recipientId=input.settings.escalationUserId;if(!recipientId||!input.escalatedAt)return;
 const settings=async(userId:string)=>decisionSettingsSchema.parse((await s.store.get<{settings:unknown}>('decision-settings',userId))?.settings??{});
 const eligible=async()=>{
  const item=await s.store.get<DecisionItem>('decision-item',input.id),session=await s.store.get<SessionRecord>('session',input.sessionId);
  if(!item||item.revision!==input.revision||!['pending','missed','paused','stalled'].includes(item.status)||!await s.decisions.creatorAuthorized(item)||!session||session.endedAt||session.ownerId!==input.ownerId||!item.escalatedAt||item.settings.escalationUserId!==recipientId||recipientId===input.ownerId)return false;
  if(!await s.auth.user(recipientId)||!await s.store.db.prepare('SELECT role FROM members WHERE session_id=? AND user_id=?').get(input.sessionId,recipientId))return false;
  const defaults=await settings(input.ownerId),policy=item.policyId?await s.store.get<DecisionPolicy>('decision-policy',item.policyId):undefined;
  if(item.policyId&&(!policy||policy.ownerId!==input.ownerId))return false;
  return (policy?.settings.escalationUserId===undefined?defaults.escalationUserId:policy.settings.escalationUserId)===recipientId;
 };
 const claim=await s.store.atomic(async()=>{
  const prior=await s.store.get<Delivery>('decision-person-delivery',input.id);
  if(prior){if(prior.status==='sending'&&prior.at<Date.now()-120000){prior.status='undeliverable';prior.reason='interrupted-delivery-unknown';await s.store.put('decision-person-delivery',prior);}return undefined;}
  const user=await s.auth.user(recipientId);const receipt:Delivery={id:input.id,sessionId:input.sessionId,ownerId:input.ownerId,recipientId,recipientName:(user?.displayName||user?.username||'Former session member').slice(0,160),requestedBy:input.creator,at:Date.now(),status:'sending',reason:'dispatching',accepted:0};
  if(!await eligible()){receipt.status='undeliverable';receipt.reason='recipient-access-or-selection-revoked';}
  const recent=(await s.store.list<Delivery>('decision-person-delivery')).filter(r=>r.at>Date.now()-3600000&&(r.ownerId===input.ownerId||r.recipientId===recipientId));
  if(receipt.status==='sending'&&recent.length>=30){receipt.status='undeliverable';receipt.reason='recipient-rate-limit';}
  await s.store.put('decision-person-delivery',receipt);return receipt;
 });
 if(!claim||claim.status!=='sending')return claim;
 const finish=async(status:Delivery['status'],reason:string,accepted=0)=>s.store.atomic(async()=>{const receipt=await s.store.get<Delivery>('decision-person-delivery',input.id);if(!receipt||receipt.status!=='sending')return receipt;Object.assign(receipt,{status,reason,accepted});await s.store.put('decision-person-delivery',receipt);return receipt;});
 try{
  const recipient=await settings(recipientId);if(input.settings.deliveryMode==='list'||effectiveDelivery(input.settings,input.urgency,Date.now())==='list'||effectiveDelivery(recipient,input.urgency,Date.now())==='list')return finish('listed','quiet-or-list-only; available-in-existing-session');
  const active=(await s.experience.receiving.viewers(input.sessionId)).some(v=>v.connected&&v.connectionMethod==='account'&&v.participantId===recipientId);
  if(effectiveDelivery(recipient,input.urgency,Date.now())==='notice'&&active)return finish('listed','active-member-session-notice');
  if(!options)return finish('undeliverable','push-not-configured; available-in-existing-session');
  const display=(await s.store.list<{id:string}>('display',input.sessionId))[0];if(!display)return finish('undeliverable','no-session-display');
  const targets=(await s.store.list<Target>('push-subscription')).filter(t=>t.ownerId===recipientId).slice(0,10);let accepted=0,attempted=0;
  for(const target of targets){
   // Keep authorization/privacy validation and provider invocation in one serialized dispatch.
   // The returned network promise is awaited OUTSIDE the transaction.
   const dispatch=await s.store.atomic(async()=>{
    if(!await eligible())return;
    const current=await s.store.get<Target>('push-subscription',target.id),browser=await s.store.get<BrowserSession>('browser',target.browserId);
    if(!current||current.ownerId!==recipientId||current.browserId!==target.browserId||!browser||browser.userId!==recipientId||Math.min(browser.expiresAt,browser.idleExpiresAt??browser.expiresAt,browser.absoluteExpiresAt??browser.expiresAt)<=Date.now()||!fullBrowser(browser)||!safePushEndpoint(current.subscription.endpoint))return;
    const ownerPrivacy=await settings(input.ownerId),recipientPrivacy=await settings(recipientId),policy=input.policyId?await s.store.get<DecisionPolicy>('decision-policy',input.policyId):undefined,policySettings=mergeDecisionSettings(ownerPrivacy,policy?.settings);
    if(effectiveDelivery(ownerPrivacy,input.urgency,Date.now())==='list'||effectiveDelivery(policySettings,input.urgency,Date.now())==='list'||effectiveDelivery(recipientPrivacy,input.urgency,Date.now())==='list')return;
    const content=ownerPrivacy.notificationContent&&policySettings.notificationContent&&recipientPrivacy.notificationContent&&input.settings.notificationContent?input.notification:undefined;
    const payload=JSON.stringify({type:'kanvas.decision',audience:'session-member',recipientUserId:recipientId,itemId:input.id,sessionId:input.sessionId,revision:input.revision,kind:input.kind,urgency:input.urgency,title:content?.title??'Kanvas check-in escalation',body:content?.body??'A shared session needs attention. Open to review.',contentAllowed:!!content,url:'/view/'+encodeURIComponent(input.sessionId)+'/'+encodeURIComponent(display.id),tag:'kanvas-decision-'+input.id,actions:[]});
    // Never mint an owner action token for a session member.
    try{return {sent:(options.send?options.send(current.subscription,payload):webpush.sendNotification(current.subscription,payload,{TTL:300,timeout:5000,urgency:input.urgency==='urgent'?'high':input.urgency==='quiet'?'low':'normal',vapidDetails:{subject:options.subject,publicKey:options.publicKey,privateKey:options.privateKey}})).then(()=>true,()=>false)};}catch{return {sent:Promise.resolve(false)};}
   });if(dispatch){attempted++;if(await dispatch.sent)accepted++;}

  }
  return finish(accepted?'accepted':'undeliverable',accepted?'provider-accepted-not-human-received':attempted?'provider-rejected':'no-current-eligible-subscription-or-access',accepted);
 }catch{return finish('undeliverable','delivery-failed; available-in-existing-session');}
}
