import {decisionActions,type DecisionItem} from '../shared/decisions.js';
import type {NativeDevices} from './native-devices.js';
import type {NativeOutcome,NativeNotification} from './native-push.js';
import type {SessionRecord} from '../shared/types.js';
import {hash} from './auth.js';
/** Called only after canonical decision routing; rechecks live state/privacy before transport. */
export async function deliverNativeDecision(native:NativeDevices,notice:DecisionItem){
 if(!native.push.transport)return {state:'unconfigured'};
 const payload=await native.store.atomic(async()=>{
  const current=await currentPayload(native,notice);if(!current)return;
  const item=notice;
  const id=hash('native-decision:'+item.id+':'+item.revision);if(await native.store.get('native-decision-delivery',id))return;
  const rows=await native.store.list<{id:string;ownerId:string;at:number}>('native-decision-delivery');if(rows.filter(x=>x.ownerId===item.ownerId&&x.at>Date.now()-3600000).length>=60)return;
  for(const old of rows)if(old.at<Date.now()-86400000)await native.store.delete('native-decision-delivery',old.id);
  const display=(await native.store.list<{id:string}>('display',item.sessionId))[0];if(!display)return;
  await native.store.put('native-decision-delivery',{id,ownerId:item.ownerId,at:Date.now()});
  return current;
 });
 if(payload)return native.push.notify(payload,()=>currentPayload(native,notice));
}

/** Parent integration supplies the canonical notificationCurrent hook from decisions ea5be7e+.
 * Fail closed on older decision lanes instead of recreating their authority/privacy backend. */
async function currentPayload(native:NativeDevices,notice:DecisionItem):Promise<NativeNotification|undefined>{
 const channel=native.service.decisions as typeof native.service.decisions & {notificationCurrent?:(snapshot:DecisionItem)=>Promise<{item:DecisionItem;contentAllowed:boolean}|undefined>};
 if(!channel.notificationCurrent)return;
 const valid=await channel.notificationCurrent(notice);if(!valid)return;
 const {item,contentAllowed}=valid,session=await native.store.get<SessionRecord>('session',item.sessionId);
 if(!session||session.endedAt||session.ownerId!==item.ownerId)return;
 const display=(await native.store.list<{id:string}>('display',item.sessionId))[0];if(!display)return;
 return {ownerId:item.ownerId,sessionId:item.sessionId,displayId:display.id,itemId:item.id,revision:item.revision,deadlineAt:item.deadlineAt+(item.kind==='checkin'?item.settings.graceSeconds*1000:0),kind:item.kind,urgency:item.urgency,actions:decisionActions(item).filter(a=>a!=='answered'&&!(item.direction==='agent'&&a==='acknowledged')) as NativeOutcome[],notificationContent:contentAllowed,notification:contentAllowed?item.notification:undefined};
}
