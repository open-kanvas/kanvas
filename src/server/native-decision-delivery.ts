import {decisionActions,effectiveDelivery,type DecisionItem} from '../shared/decisions.js';
import type {NativeDevices} from './native-devices.js';
import type {NativeOutcome} from './native-push.js';
import type {SessionRecord} from '../shared/types.js';
import {hash} from './auth.js';
/** Called only after canonical decision routing; rechecks live state/privacy before transport. */
export async function deliverNativeDecision(native:NativeDevices,notice:DecisionItem){
 if(!native.push.transport)return {state:'unconfigured'};
 const payload=await native.store.atomic(async()=>{
  const item=await native.store.get<DecisionItem>('decision-item',notice.id),session=await native.store.get<SessionRecord>('session',notice.sessionId);
  if(!item||item.status!=='pending'||item.revision!==notice.revision||!session||session.endedAt||session.ownerId!==item.ownerId)return;
  const current=(await native.service.decisions.configuration({userId:item.ownerId})).settings;
  if(effectiveDelivery(current,item.urgency,Date.now())==='list'||item.settings.deliveryMode==='list')return;
  const deadlineAt=item.deadlineAt+(item.kind==='checkin'?item.settings.graceSeconds*1000:0);if(deadlineAt<=Date.now())return;
  const id=hash('native-decision:'+item.id+':'+item.revision);if(await native.store.get('native-decision-delivery',id))return;
  const rows=await native.store.list<{id:string;ownerId:string;at:number}>('native-decision-delivery');if(rows.filter(x=>x.ownerId===item.ownerId&&x.at>Date.now()-3600000).length>=60)return;
  for(const old of rows)if(old.at<Date.now()-86400000)await native.store.delete('native-decision-delivery',old.id);
  const display=(await native.store.list<{id:string}>('display',item.sessionId))[0];if(!display)return;
  await native.store.put('native-decision-delivery',{id,ownerId:item.ownerId,at:Date.now()});
  const content=current.notificationContent&&item.settings.notificationContent?item.notification:undefined;
  return {ownerId:item.ownerId,sessionId:item.sessionId,displayId:display.id,itemId:item.id,revision:item.revision,deadlineAt,kind:item.kind,urgency:item.urgency,actions:decisionActions(item).filter(a=>a!=='answered'&&!(item.direction==='agent'&&a==='acknowledged')) as NativeOutcome[],notificationContent:!!content,notification:content};
 });
 if(payload)return native.push.notify(payload);
}
