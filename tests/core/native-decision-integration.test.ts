import {afterEach,expect,it} from 'vitest';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {startHarness,success,type Harness} from './harness';
import {hash} from '../../src/server/auth';
import {nativeSigningText,nativePrincipal} from '../../src/server/native-devices';
import {deliverNativeDecision} from '../../src/server/native-decision-delivery';
import type {NativeEnvelope} from '../../src/server/native-push';
let h:Harness;afterEach(async()=>h?.close());
it('delivers canonical decision items and native signed actions with human attribution, no policy power',async()=>{
 const delivered:NativeEnvelope[]=[];h=await startHarness({nativeOptions:{transport:{send:async(_token,payload)=>{delivered.push(payload);return {id:'mock-provider'};}}}});
 const owner=await h.account(),session=await owner.session();await owner.display(session.id);const s=h.runtime.service;
 const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),d=success(await owner.request<any>('POST','/api/native/enroll',{publicKey:k.publicKey.export({type:'spki',format:'der'}).toString('base64'),type:'phone',name:'Phone',installationId:crypto.randomUUID(),confirm:true}));
 const invoke=async(purpose:string,payload:any)=>{const digest=hash(JSON.stringify(payload)),c=success(await owner.request<any>('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose,digest})));return owner.request<any>('POST','/api/native/prove',{deviceId:d.deviceId,challengeId:c.challengeId,purpose,payload,signature:sign('sha256',Buffer.from(nativeSigningText({id:c.challengeId,nonce:c.nonce,purpose,digest})),k.privateKey).toString('base64')});};
 success(await invoke('register-push',{token:'native-integration-registration-token'}));const ownerP={userId:owner.user!.id,browserId:hash(owner.cookies.get('kanvas')!)};
 await s.decisions.configure(ownerP,{settings:{quietStart:0,quietEnd:0,delivery:{normal:'push',urgent:'push',quiet:'list'},notificationContent:true}});
 const agentKey=await s.sessionAgentKeys.create(ownerP,{sessionId:session.id,name:'Agent',lifetimeSeconds:600,requestId:randomUUID()}),agent=await s.auth.authorize({get:()=> 'Bearer '+agentKey.secret} as any);
 const create=async(kind:'decision'|'hold'|'checkin',urgency='normal')=>s.decisions.create(agent,{sessionId:session.id,requestId:randomUUID(),kind,title:'Review',urgency,notification:{title:'Review update',body:'Explicit notification'}});
 const first=(await create('decision')).item;await expect.poll(()=>delivered.length).toBe(1);expect(delivered[0]).toMatchObject({itemId:first.id,deviceId:d.deviceId,contentAllowed:true,title:'Review update'});
 const a={token:delivered[0].actionToken,outcome:'approved'},receipt=success(await invoke('action',a));expect(receipt.item.status).toBe('approved');expect(receipt.item.answeredBy).toMatchObject({kind:'human',id:'native:'+d.deviceId});expect(success(await invoke('action',a))).toEqual(receipt);expect((await invoke('action',{...a,outcome:'denied'})).status).toBe(409);
 const second=(await create('decision')).item;await expect.poll(()=>delivered.length).toBe(2);expect(success(await invoke('action',{token:delivered.at(-1)!.actionToken,outcome:'denied'})).item.status).toBe('denied');
 const hold=(await create('hold')).item;await expect.poll(()=>delivered.length).toBe(3);expect(success(await invoke('action',{token:delivered.at(-1)!.actionToken,outcome:'stopped'})).item.status).toBe('stopped');
 const before=delivered.length;const quiet=(await create('decision','quiet')).item;expect(delivered).toHaveLength(before);await deliverNativeDecision(h.runtime.native,quiet);expect(delivered).toHaveLength(before);
 await s.decisions.configure(ownerP,{settings:{quietStart:0,quietEnd:0,delivery:{normal:"push",urgent:"push",quiet:"list"},notificationContent:false}});await create('decision');await expect.poll(()=>delivered.length).toBe(before+1);expect(delivered.at(-1)).toMatchObject({contentAllowed:false,title:'Kanvas needs you'});
 const p=nativePrincipal(await h.runtime.native.current(d.deviceId));await expect(s.decisions.configure(p,{settings:{agentsMayAnswer:true}})).rejects.toThrow();await expect(s.decisions.policy(p,{name:'Forbidden',rules:'No',settings:{}})).rejects.toThrow();await expect(s.decisions.removePolicy(p,'anything')).rejects.toThrow();
 await h.runtime.native.revoke(ownerP.userId,d.deviceId);await expect(s.decisions.answer(p,{sessionId:session.id,itemId:second.id,requestId:'revoked',expectedRevision:0,outcome:'approved'})).rejects.toThrow();
});

it('rechecks canonical privacy and authority between native targets without holding the network lock',async()=>{
 const delivered:NativeEnvelope[]=[];let release:()=>void=()=>{},blocked=false;
 h=await startHarness({nativeOptions:{transport:{send:async(_token,payload)=>{delivered.push(payload);if(blocked&&delivered.length===1)await new Promise<void>(resolve=>{release=resolve;});return {id:'mock'};}}}});
 const owner=await h.account(),session=await owner.session();await owner.display(session.id);const s=h.runtime.service,p={userId:owner.user!.id,browserId:hash(owner.cookies.get('kanvas')!)};
 for(let i=0;i<2;i++){const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),d=success(await owner.request<any>('POST','/api/native/enroll',{publicKey:key.publicKey.export({type:'spki',format:'der'}).toString('base64'),type:'phone',name:'Phone '+i,installationId:crypto.randomUUID(),confirm:true}));const payload={token:'dispatch-native-registration-'+i},purpose='register-push',digest=hash(JSON.stringify(payload)),c=success(await owner.request<any>('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose,digest})));success(await owner.request<any>('POST','/api/native/prove',{deviceId:d.deviceId,challengeId:c.challengeId,purpose,payload,signature:sign('sha256',Buffer.from(nativeSigningText({id:c.challengeId,nonce:c.nonce,purpose,digest})),key.privateKey).toString('base64')}));}
 await s.decisions.configure(p,{settings:{quietStart:0,quietEnd:0,delivery:{quiet:'list',normal:'push',urgent:'push'},notificationContent:true}});
 const key=await s.sessionAgentKeys.create(p,{sessionId:session.id,name:'Agent',lifetimeSeconds:600,requestId:randomUUID()}),agent=await s.auth.authorize({get:()=> 'Bearer '+key.secret} as any);
 s.decisions.setNativeDelivery(async()=>{});
 const create=async()=>s.decisions.create(agent,{sessionId:session.id,requestId:randomUUID(),kind:'decision',title:'Review',notification:{title:'Explicit',body:'Private content'}});
 const first=(await create()).item;blocked=true;const sending=deliverNativeDecision(h.runtime.native,first);await expect.poll(()=>delivered.length).toBe(1);
 try{await s.decisions.configure(p,{settings:{notificationContent:false}});}finally{release();}
 await sending;expect(delivered).toHaveLength(2);expect(delivered[0].contentAllowed).toBe(true);expect(delivered[1]).toMatchObject({contentAllowed:false,title:'Kanvas needs you'});
 expect((await s.decisions.configuration(p)).settings).toMatchObject({quietStart:0,quietEnd:0,delivery:{quiet:'list',normal:'push',urgent:'push'}});
 delivered.length=0;blocked=true;const second=(await create()).item,sending2=deliverNativeDecision(h.runtime.native,second);await expect.poll(()=>delivered.length).toBe(1);
 try{await s.decisions.answer(p,{sessionId:session.id,itemId:second.id,requestId:randomUUID(),expectedRevision:0,outcome:'denied'});}finally{release();}
 await sending2;expect(delivered).toHaveLength(1);
 blocked=false;delivered.length=0;const third=(await create()).item;await s.decisions.configure(p,{settings:{delivery:{normal:'list'}}});await deliverNativeDecision(h.runtime.native,third);expect(delivered).toHaveLength(0);
 await s.decisions.configure(p,{settings:{delivery:{normal:'push'}}});const fourth=(await create()).item;const hour=new Date().getUTCHours();await s.decisions.configure(p,{settings:{quietStart:hour,quietEnd:(hour+1)%24}});await deliverNativeDecision(h.runtime.native,fourth);expect(delivered).toHaveLength(0);
});
