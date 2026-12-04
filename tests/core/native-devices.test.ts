import {afterEach,expect,it,vi} from 'vitest';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {startHarness,success,denied,PNG,type Harness,type Browser} from './harness';
import {AppError} from '../../src/server/store.js';
import {hash,type BrowserSession} from '../../src/server/auth.js';
import {nativeSigningText,type NativeDevice} from '../../src/server/native-devices.js';
import {fcmTransport,notificationEnvelope,type NativeEnvelope,type NativeNotification} from '../../src/server/native-push.js';
let h:Harness;afterEach(async()=>{await h?.close();});
function key(){const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'});return {...k,spki:k.publicKey.export({format:'der',type:'spki'}).toString('base64')};}
async function enroll(b:Browser,type='phone'){const k=key(),d=success(await b.request<any>('POST','/api/native/enroll',{publicKey:k.spki,type,name:'Test device',confirm:true}));return {...k,...d};}
async function proof(d:any,purpose:string,payload:any={}){const digest=hash(JSON.stringify(payload));const c=success(await h.browser().request<any>('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose,digest})));return {deviceId:d.deviceId,challengeId:c.challengeId,purpose,payload,signature:sign('sha256',Buffer.from(nativeSigningText({id:c.challengeId,nonce:c.nonce,purpose,digest})),d.privateKey).toString('base64')};}
async function invoke(d:any,purpose:string,payload:any={}){return h.browser().request<any>('POST','/api/native/prove',await proof(d,purpose,payload));}
const notice=(ownerId:string):NativeNotification=>({ownerId,sessionId:'session',displayId:'display',itemId:'item',revision:7,deadlineAt:Date.now()+300000,kind:'decision',actions:['approved','denied']});
it('requires explicit current browser consent and CSRF, restricts P256 and owner device management',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),k=key(),a={publicKey:k.spki,type:'phone',name:'Phone',confirm:true};
 denied(await owner.request('POST','/api/native/enroll',a,{csrf:null}));expect((await owner.request('POST','/api/native/enroll',{...a,confirm:false})).status).toBe(400);
 const wrong=generateKeyPairSync('ec',{namedCurve:'secp384r1'}).publicKey.export({format:'der',type:'spki'}).toString('base64');expect((await owner.request('POST','/api/native/enroll',{...a,publicKey:wrong})).status).toBe(400);
 const d=await enroll(owner);denied(await other.request('DELETE','/api/native/devices/'+d.deviceId));denied(await owner.request('DELETE','/api/native/devices/'+d.deviceId,undefined,{csrf:null}));
 const list=success(await owner.request<any>('GET','/api/native/devices'));expect(list.devices).toHaveLength(1);expect(JSON.stringify(list)).not.toContain(d.spki);
 const browserId=hash(owner.cookies.get('kanvas')!);const b=(await h.runtime.store.get<BrowserSession>('browser',browserId))!;b.expiresAt=Date.now()-1;await h.runtime.store.put('browser',b);
 expect((await owner.request('POST','/api/native/enroll',a)).status).toBe(401);expect(success(await invoke(d,'settings')).deviceId).toBe(d.deviceId);
});
it('binds proof to nonce, payload digest, purpose and device; consumes once with concurrent replay',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),other=await enroll(owner);const p=await proof(d,'settings');
 expect((await h.browser().request('POST','/api/native/prove',{...p,payload:{bootEnabled:true}})).status).toBe(401);
 expect((await h.browser().request('POST','/api/native/prove',{...p,purpose:'bootstrap'})).status).toBe(401);
 expect((await h.browser().request('POST','/api/native/prove',{...p,deviceId:other.deviceId})).status).toBe(401);
 const outcomes=await Promise.all([h.browser().request('POST','/api/native/prove',p),h.browser().request('POST','/api/native/prove',p)]);expect(outcomes.map(x=>x.status).sort()).toEqual([200,401]);
 const expired=await proof(d,'settings'),c=await h.runtime.store.get<any>('native-challenge',expired.challengeId);c.expiresAt=Date.now()-1;await h.runtime.store.put('native-challenge',c);expect((await h.browser().request('POST','/api/native/prove',expired)).status).toBe(401);
 const bad=await proof(d,'set-settings',{bootEnabled:true});expect((await h.browser().request('POST','/api/native/prove',bad)).status).toBe(403);expect((await h.browser().request('POST','/api/native/prove',bad)).status).toBe(401);
});
it('denies grants on per-device/account revocation and absent accounts',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),d2=await enroll(owner);const p=await proof(d,'settings');success(await owner.request('DELETE','/api/native/devices/'+d.deviceId));expect((await h.browser().request('POST','/api/native/prove',p)).status).toBe(401);
 success(await owner.request('DELETE','/api/native/devices'));await expect(proof(d2,'settings')).rejects.toThrow();
 const d3=await enroll(owner),p3=await proof(d3,'settings');await h.runtime.store.db.prepare('DELETE FROM users WHERE id=?').run(owner.user!.id);expect((await h.browser().request('POST','/api/native/prove',p3)).status).toBe(401);
});
it('keeps scoped TV bound to original pairing and refuses phone actions or other sessions',async()=>{
 h=await startHarness();const owner=await h.account(),session=await owner.session(),display=await owner.display(session.id),guest=h.browser();
 const b=await h.runtime.auth.issueBrowser(owner.user!.id,{cookie:(name:string,value:string)=>guest.cookies.set(name,value)} as any,{scopedSessionId:session.id,scopedDisplayId:display.id,pairingId:'pairing'});guest.csrf=b.csrf;
 const pair={id:'pairing',ownerId:owner.user!.id,sessionId:session.id,displayId:display.id,browserSessionId:b.id,status:'approved',grantExpiresAt:Date.now()+3600000};await h.runtime.store.put('pairing',pair);
 expect((await guest.request('POST','/api/native/enroll',{publicKey:key().spki,type:'phone',name:'x',confirm:true})).status).toBe(403);
 const d=await enroll(guest,'tv');expect(success(await invoke(d,'set-settings',{bootEnabled:true})).bootEnabled).toBe(true);expect((await invoke(d,'register-push',{token:'registration-token-abcdefghijklmnop'})).status).toBe(403);
 const viewer=h.browser();success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));expect((await viewer.detail(session.id)).session.id).toBe(session.id);const another=await owner.session();denied(await viewer.request('GET','/api/sessions/'+another.id));
 pair.grantExpiresAt=Date.now()-1;await h.runtime.store.put('pairing',pair);expect((await viewer.request('GET','/api/sessions/'+session.id)).status).toBe(401);await expect(proof(d,'settings')).rejects.toThrow();
});
it('bootstraps a separate read-only view cookie, not browser owner authority, and rechecks revocation',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),session=await owner.session(),viewer=h.browser();success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));
 const me=success(await viewer.request<any>('GET','/api/auth/me'));expect(me).toMatchObject({nativeViewOnly:true,nativeDeviceId:d.deviceId});expect(me.csrfToken).toBeUndefined();expect((await viewer.detail(session.id)).session.id).toBe(session.id);success(await viewer.request('GET','/api/sessions'));
 expect((await viewer.request('POST','/api/sessions',{name:'No'})).status).toBe(401);expect((await viewer.request('GET','/api/tokens')).status).toBe(401);expect((await viewer.request('GET','/api/native/devices')).status).toBe(401);
 await h.runtime.native.revoke(owner.user!.id,d.deviceId);expect((await viewer.request('GET','/api/sessions/'+session.id)).status).toBe(401);
});
it('registers actual device tokens while explicitly reporting provider unconfigured',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner);expect(success(await invoke(d,'register-push',{token:'real-registration-token-abcdefghijklmnop'}))).toMatchObject({registered:true,configured:false,state:'unconfigured'});
 expect(await h.runtime.native.push.notify(notice(owner.user!.id))).toEqual({state:'unconfigured',sent:0});
});
it('keeps content generic by default and sends explicit privacy-gated content with per-device action grants',async()=>{
 const deliveries:{token:string;payload:NativeEnvelope}[]=[],answer=vi.fn(async(p,args)=>({done:true,revision:args.expectedRevision+1}));
 h=await startHarness({nativeOptions:{transport:{send:async(token,payload)=>{deliveries.push({token,payload});return {id:'provider-receipt'};}},answer}});const owner=await h.account(),d=await enroll(owner),other=await enroll(owner);
 success(await invoke(d,'register-push',{token:'device-token-abcdefghijklmnop'}));await h.runtime.native.push.notify({...notice(owner.user!.id),sessionId:(await owner.session()).id,notification:{title:'PRIVATE',body:'SECRET'}});
 expect(deliveries).toHaveLength(1);const payload=deliveries[0].payload;expect(JSON.stringify(payload)).not.toContain('SECRET');expect(payload.title).toBe('Kanvas needs you');expect(payload.deviceId).toBe(d.deviceId);expect(payload.contentAllowed).toBe(false);expect(payload.expiresAt).toBeGreaterThan(Date.now());expect(payload.expiresAt).toBeLessThanOrEqual(Date.now()+300000);expect(payload.actionToken).toBeTruthy();expect(payload.url).not.toContain(payload.actionToken!);
 expect((await invoke(other,'action',{token:payload.actionToken,outcome:'approved'})).status).toBe(409);
 const action={token:payload.actionToken,outcome:'approved'};success(await invoke(d,'action',action));success(await invoke(d,'action',action));expect(answer).toHaveBeenCalledTimes(1);expect(answer.mock.calls[0][0]).toMatchObject({nativeDeviceId:d.deviceId});expect(answer.mock.calls[0][0].browserId).toBeUndefined();
 expect((await invoke(d,'action',{...action,outcome:'denied'})).status).toBe(409);
 const explicit=notificationEnvelope({...notice(owner.user!.id),urgency:'quiet',notificationContent:true,notification:{title:'Review update',body:'Ready to review'}},d.deviceId);expect(explicit).toMatchObject({deviceId:d.deviceId,contentAllowed:true,urgency:'quiet',title:'Review update',body:'Ready to review'});
 expect(notificationEnvelope({...notice(owner.user!.id),notificationContent:true,notification:{body:'password secret'}},d.deviceId).body).toBe('Open Kanvas to review this request.');
});
it('shares validated media and untrusted text to owned session inbox with idempotency',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),session=await owner.session(),display=await owner.display(session.id),revision=(await owner.detail(session.id)).displays[0].revision;
 const text={sessionId:session.id,displayId:display.id,revision,requestId:randomUUID(),text:'https://example.test/untrusted'};const result=success(await invoke(d,'share',text));expect(success(await invoke(d,'share',text))).toEqual(result);
 expect((await invoke(d,'share',{...text,text:'changed'})).status).toBe(409);
 const upload={sessionId:session.id,displayId:display.id,revision,requestId:randomUUID(),name:'photo.png',mimeType:'image/png',base64:PNG};expect(success(await invoke(d,'share',upload))).toMatchObject({assetId:expect.any(String)});
 expect((await invoke(d,'share',{...upload,requestId:randomUUID(),base64:Buffer.from('not png').toString('base64')})).status).toBe(400);
 const other=await h.account(),foreign=await other.session();denied(await invoke(d,'share',{...text,sessionId:foreign.id,requestId:randomUUID()}));
 expect((await owner.detail(session.id)).interactions.map(i=>i.actionId)).toEqual(expect.arrayContaining(['native.share','assets.upload']));
});
it('implements HTTP-v1 with injectable credential provider and sanitized provider failures',async()=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify({name:'projects/test/messages/1'}),{status:200})),transport=fcmTransport({projectId:'test-project',accessToken:async()=> 'private-access',fetch:fetcher as any});
 const payload=notificationEnvelope({...notice('owner'),urgency:'urgent'},'native-device');expect(await transport.send('registration',payload)).toEqual({id:'projects/test/messages/1'});const [url,options]=fetcher.mock.calls[0] as any;expect(url).toBe('https://fcm.googleapis.com/v1/projects/test-project/messages:send');expect(JSON.parse(options.body).message).toMatchObject({token:'registration',android:{priority:'HIGH'},data:{payload:JSON.stringify(payload)}});
 const broken=fcmTransport({projectId:'test-project',accessToken:async()=> 'private',fetch:(async()=>new Response('PRIVATE PROVIDER BODY',{status:403})) as any});await expect(broken.send('token',payload)).rejects.toMatchObject({code:'NATIVE_PUSH_FAILED'});
});


it('rechecks disabled and rebound receiver pairing, never promotes a scoped TV grant',async()=>{
 h=await startHarness();const owner=await h.account(),session=await owner.session(),display=await owner.display(session.id),guest=h.browser();
 const b=await h.runtime.auth.issueBrowser(owner.user!.id,{cookie:(name:string,value:string)=>guest.cookies.set(name,value)} as any,{scopedSessionId:session.id,scopedDisplayId:display.id,pairingId:'bound-pairing'});guest.csrf=b.csrf;
 const pair={id:'bound-pairing',ownerId:owner.user!.id,sessionId:session.id,displayId:display.id,browserSessionId:b.id,status:'approved',grantExpiresAt:Date.now()+3600000};await h.runtime.store.put('pairing',pair);
 const d=await enroll(guest,'tv'),pending=await proof(d,'settings');pair.status='revoked';await h.runtime.store.put('pairing',pair);expect((await h.browser().request('POST','/api/native/prove',pending)).status).toBe(401);
 pair.status='approved';pair.browserSessionId='replacement-browser';await h.runtime.store.put('pairing',pair);expect((await h.browser().request('POST','/api/native/prove',pending)).status).toBe(401);
});
it('does not resurrect expired browser authentication when native viewing is present',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner);success(await owner.request('POST','/api/native/prove',await proof(d,'bootstrap')));
 const b=(await h.runtime.store.get<BrowserSession>('browser',hash(owner.cookies.get('kanvas')!)))!;b.expiresAt=Date.now()-1;await h.runtime.store.put('browser',b);
 expect((await owner.request('GET','/api/auth/me')).status).toBe(401);expect((await owner.request('GET','/api/sessions')).status).toBe(401);
});
it('expires bounded action tokens, preserves item revision CAS and limits challenge exhaustion',async()=>{
 const payloads:NativeEnvelope[]=[],answer=vi.fn(async()=>{throw new AppError('REVISION_CONFLICT','changed',409);});
 h=await startHarness({nativeOptions:{transport:{send:async(_t,p)=>{payloads.push(p);return {id:'receipt'};}},answer}});const owner=await h.account(),d=await enroll(owner);success(await invoke(d,'register-push',{token:'registration-token-abcdefghijklmn'}));await h.runtime.native.push.notify({...notice(owner.user!.id),sessionId:(await owner.session()).id});
 expect((await invoke(d,'action',{token:payloads[0].actionToken,outcome:'approved'})).status).toBe(409);expect(answer).toHaveBeenCalledOnce();
 const grant=await h.runtime.store.get<any>('native-action',hash(payloads[0].actionToken!));expect(grant.usedAt).toBeUndefined();grant.expiresAt=Date.now()-1;await h.runtime.store.put('native-action',grant);
 expect((await invoke(d,'action',{token:payloads[0].actionToken,outcome:'approved'})).status).toBe(409);expect(answer).toHaveBeenCalledOnce();
 for(let i=0;i<10;i++)await proof(d,'settings');const result=await h.browser().request('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose:'settings',digest:hash('{}')}));expect(result.status).toBe(429);
});


it('keeps native viewers separately identified and closes revoked live delivery',async()=>{
 h=await startHarness();const owner=await h.account(),session=await owner.session(),display=await owner.display(session.id),d=await enroll(owner),viewer=h.browser();success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));
 const controller=new AbortController();const stream=await viewer.raw('/api/sessions/'+session.id+'/events?displayId='+display.id+'&tabId=native-test',{}, {signal:controller.signal});expect(stream.status).toBe(200);const reader=stream.body!.getReader();expect((await reader.read()).done).toBe(false);
 await h.runtime.native.revoke(owner.user!.id,d.deviceId);h.runtime.service.emit({type:'update',sessionId:session.id,displayId:display.id});
 let ended=false;for(let i=0;i<5;i++){const chunk=await reader.read();if(chunk.done){ended=true;break;}}expect(ended).toBe(true);controller.abort();
});


it('rejects foreign origin enrollment, unknown purposes, invalid signatures and expired device grants',async()=>{
 h=await startHarness();const owner=await h.account(),k=key();expect((await owner.request('POST','/api/native/enroll',{publicKey:k.spki,type:'phone',name:'Phone',confirm:true},{origin:'https://evil.test'})).status).toBe(403);
 const d=await enroll(owner);expect((await h.browser().request('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose:'owner-token',digest:hash('{}')}))).status).toBe(400);
 const p=await proof(d,'settings');expect((await h.browser().request('POST','/api/native/prove',{...p,signature:sign('sha256',Buffer.from('wrong'),key().privateKey).toString('base64')})).status).toBe(401);
 const record=(await h.runtime.store.get<NativeDevice>('native-device',d.deviceId))!;record.expiresAt=Date.now()-1;await h.runtime.store.put('native-device',record);expect((await h.browser().request('POST','/api/native/prove',p)).status).toBe(401);
});


it('checks finite native view lifetime on retained principals without renewing the grant',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),session=await owner.session();
 await expect(h.runtime.auth.assertCurrent({userId:owner.user!.id,nativeDeviceId:d.deviceId,nativeViewOnly:true,nativeViewExpiresAt:Date.now()-1},'read',session.id)).rejects.toMatchObject({code:'NATIVE_UNAUTHORIZED'});
 await expect(h.runtime.auth.assertCurrent({userId:owner.user!.id,nativeDeviceId:d.deviceId,nativeViewOnly:true,nativeViewExpiresAt:Date.now()+60000},'publish',session.id)).rejects.toMatchObject({code:'FORBIDDEN'});
 await expect(h.runtime.auth.assertCurrent({userId:owner.user!.id,nativeDeviceId:d.deviceId,browserId:'fabricated'},'read',session.id)).rejects.toMatchObject({code:'FORBIDDEN'});
});


it('binds native shared upload to current owner even when a native id is forged or view-only',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),d=await enroll(owner),session=await owner.session(),display=await owner.display(session.id);const upload={requestId:randomUUID(),revision:(await owner.detail(session.id)).displays[0].revision,name:'photo.png',mimeType:'image/png',base64:PNG};
 await expect(h.runtime.service.sessionUploads.upload({userId:other.user!.id,nativeDeviceId:d.deviceId},session.id,display.id,upload)).rejects.toMatchObject({code:'FORBIDDEN'});
 await expect(h.runtime.service.sessionUploads.upload({userId:owner.user!.id,nativeDeviceId:d.deviceId,nativeViewOnly:true,nativeViewExpiresAt:Date.now()+60000},session.id,display.id,upload)).rejects.toMatchObject({code:'FORBIDDEN'});
});


it('keeps action token authorization private to the enrolled owner and revocation invalidates issued actions',async()=>{
 const payloads:NativeEnvelope[]=[],answer=vi.fn(async()=>({ok:true}));h=await startHarness({nativeOptions:{transport:{send:async(_t,p)=>{payloads.push(p);return {id:'receipt'};}},answer}});
 const owner=await h.account(),d=await enroll(owner);success(await invoke(d,'register-push',{token:'registered-phone-token-abcdefghijkl'}));await h.runtime.native.push.notify({...notice(owner.user!.id),sessionId:(await owner.session()).id});const action={token:payloads[0].actionToken,outcome:'approved'},signed=await proof(d,'action',action);
 success(await owner.request('DELETE','/api/native/devices/'+d.deviceId));expect((await h.browser().request('POST','/api/native/prove',signed)).status).toBe(401);expect(answer).not.toHaveBeenCalled();expect((await h.runtime.native.push.notify(notice(owner.user!.id))).sent).toBe(0);
});


it('enforces browser owner TV settings and rejects scoped or other-account settings changes',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),tv=await enroll(owner,'tv'),phone=await enroll(owner);const path='/api/native/devices/'+tv.deviceId+'/settings';
 success(await owner.request('PATCH',path,{bootEnabled:true}));expect(success(await invoke(tv,'settings')).bootEnabled).toBe(true);
 denied(await other.request('PATCH',path,{bootEnabled:false}));denied(await owner.request('PATCH',path,{bootEnabled:false},{csrf:null}));expect((await owner.request('PATCH','/api/native/devices/'+phone.deviceId+'/settings',{bootEnabled:true})).status).toBe(403);
});

async function temporaryScreen(){
 const owner=await h.account(),session=await owner.session(),display=await owner.display(session.id),screen=h.browser();
 const b=await h.runtime.auth.issueBrowser(owner.user!.id,{cookie:(name:string,value:string)=>screen.cookies.set(name,value)} as any,{scopedSessionId:session.id,scopedDisplayId:display.id,pairingId:'temporary-screen'});screen.csrf=b.csrf;
 const pair={id:'temporary-screen',ownerId:owner.user!.id,sessionId:session.id,displayId:display.id,browserSessionId:b.id,status:'approved',grantExpiresAt:Date.now()+3600000};await h.runtime.store.put('pairing',pair);
 const source=await enroll(screen,'tv');return {owner,session,display,screen,b,pair,source};
}
it('creates a separately consented durable screen grant without owner cookies or upgrading the temporary grant',async()=>{
 h=await startHarness();const {owner,session,display,screen,pair,source}=await temporaryScreen(),other=await h.account();const path='/api/native/devices/'+source.deviceId+'/authorize-screen';
 denied(await screen.request('POST',path,{confirm:true}));denied(await other.request('POST',path,{confirm:true}));denied(await owner.request('POST',path,{confirm:true},{csrf:null}));expect((await owner.request('POST',path,{confirm:false})).status).toBe(400);
 const approved=success(await owner.request<any>('POST',path,{confirm:true}));expect(approved).toMatchObject({scope:'durable-screen',sessionId:session.id,displayId:display.id,targetVersion:0});expect(approved.deviceId).not.toBe(source.deviceId);
 expect((await h.runtime.store.get<NativeDevice>('native-device',source.deviceId))?.pairingId).toBe(pair.id);expect((await h.runtime.store.get<NativeDevice>('native-device',approved.deviceId))?.pairingId).toBeUndefined();
 expect(success(await invoke(source,'settings')).replacementDeviceId).toBe(approved.deviceId);expect((await owner.request('POST',path,{confirm:true})).status).toBe(409);
 const durable={...source,deviceId:approved.deviceId},viewer=h.browser();success(await viewer.request('POST','/api/native/prove',await proof(durable,'bootstrap')));expect(viewer.cookies.has('kanvas')).toBe(false);expect(success(await viewer.request('GET','/api/auth/me'))).toMatchObject({viewOnly:true,nativeViewOnly:true,sessionId:session.id});
 pair.status='revoked';pair.grantExpiresAt=Date.now()-1;await h.runtime.store.put('pairing',pair);await expect(proof(source,'settings')).rejects.toThrow();expect((await viewer.detail(session.id)).displays.map(d=>d.id)).toEqual([display.id]);
 expect(success(await viewer.request<any[]>('GET','/api/sessions')).map(s=>s.id)).toEqual([session.id]);denied(await viewer.request('GET','/api/native/devices'),[401]);denied(await invoke(durable,'action',{token:'invalid',outcome:'approved'}));denied(await invoke(durable,'share',{}));denied(await invoke(durable,'register-push',{token:'registration-token-1234567890'}));
 const ownerBrowser=(await h.runtime.store.get<BrowserSession>('browser',hash(owner.cookies.get('kanvas')!)))!;ownerBrowser.expiresAt=Date.now()-1;await h.runtime.store.put('browser',ownerBrowser);expect(success(await invoke(durable,'settings')).scope).toBe('durable-screen');
});
it('retargets only the owner-selected display with stable native identity and CAS; invalidates retained stream authority',async()=>{
 h=await startHarness();const {owner,session,display,source}=await temporaryScreen();const approved=success(await owner.request<any>('POST','/api/native/devices/'+source.deviceId+'/authorize-screen',{confirm:true})),d={...source,deviceId:approved.deviceId},viewer=h.browser();success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));
 const next=await owner.display(session.id),path='/api/native/devices/'+d.deviceId+'/target',target={sessionId:session.id,displayId:next.id,expectedVersion:0,confirm:true};
 const principal={userId:owner.user!.id,nativeDeviceId:d.deviceId,nativeTargetVersion:0,nativeViewOnly:true,nativeViewExpiresAt:Date.now()+60000};await h.runtime.auth.assertCurrent(principal,'read',session.id);
 const controller=new AbortController(),stream=await viewer.raw('/api/sessions/'+session.id+'/events?displayId='+display.id+'&tabId=durable',{},{signal:controller.signal});expect(stream.status).toBe(200);const reader=stream.body!.getReader();await reader.read();
 denied(await owner.request('PATCH',path,target,{csrf:null}));const other=await h.account(),foreign=await other.session(),fd=await other.display(foreign.id);denied(await owner.request('PATCH',path,{...target,sessionId:foreign.id,displayId:fd.id}));
 const changed=success(await owner.request<any>('PATCH',path,target));expect(changed).toMatchObject({deviceId:d.deviceId,targetVersion:1,expiresAt:approved.expiresAt,displayId:next.id});expect((await owner.request('PATCH',path,target)).status).toBe(409);
 await expect(h.runtime.auth.assertCurrent(principal,'read',session.id)).rejects.toMatchObject({code:'NATIVE_TARGET_CHANGED'});
 let ended=false;for(let i=0;i<5;i++){if((await reader.read()).done){ended=true;break;}}expect(ended).toBe(true);controller.abort();
 expect((await viewer.detail(session.id)).displays.map(d=>d.id)).toEqual([next.id]);denied(await viewer.request('GET','/api/sessions/'+session.id+'/displays/'+display.id));expect(success(await invoke(d,'bootstrap')).route).toBe('/view/'+session.id+'/'+next.id);
 success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));const otherSession=await owner.session(),otherDisplay=await owner.display(otherSession.id);success(await owner.request('PATCH',path,{sessionId:otherSession.id,displayId:otherDisplay.id,expectedVersion:1,confirm:true}));denied(await viewer.request('GET','/api/sessions/'+session.id));expect((await viewer.detail(otherSession.id)).session.id).toBe(otherSession.id);
 success(await owner.request('DELETE','/api/native/devices/'+d.deviceId));denied(await owner.request('PATCH',path,{...target,expectedVersion:2}),[401]);expect((await viewer.request('GET','/api/auth/me')).status).toBe(401);await expect(proof(d,'settings')).rejects.toThrow();
});
it('rechecks current durable target ownership, lifecycle, existence and grant expiry; owner can recover an invalid old target',async()=>{
 h=await startHarness();const {owner,session,source}=await temporaryScreen(),approved=success(await owner.request<any>('POST','/api/native/devices/'+source.deviceId+'/authorize-screen',{confirm:true})),d={...source,deviceId:approved.deviceId};
 const stored=await h.runtime.store.get<any>('session',session.id);stored.endedAt=new Date().toISOString();await h.runtime.store.put('session',stored);await expect(proof(d,'settings')).rejects.toThrow();
 const next=await owner.session(),display=await owner.display(next.id);success(await owner.request('PATCH','/api/native/devices/'+d.deviceId+'/target',{sessionId:next.id,displayId:display.id,expectedVersion:0,confirm:true}));expect(success(await invoke(d,'settings')).deviceId).toBe(d.deviceId);
 const target=await h.runtime.store.get<any>('session',next.id);target.ownerId=(await h.account()).user!.id;await h.runtime.store.put('session',target);await expect(proof(d,'settings')).rejects.toThrow();target.ownerId=owner.user!.id;await h.runtime.store.put('session',target);
 await h.runtime.store.delete('display',display.id);await expect(proof(d,'settings')).rejects.toThrow();
 const grant=(await h.runtime.store.get<NativeDevice>('native-device',d.deviceId))!;grant.expiresAt=Date.now()-1;await h.runtime.store.put('native-device',grant);denied(await owner.request('PATCH','/api/native/devices/'+d.deviceId+'/target',{sessionId:session.id,displayId:'missing',expectedVersion:1,confirm:true}),[401]);
});
it('requires fresh owner consent and bounds signed replacement discovery to ten minutes',async()=>{
 h=await startHarness();const {owner,source}=await temporaryScreen(),path='/api/native/devices/'+source.deviceId+'/authorize-screen';
 const b=(await h.runtime.store.get<BrowserSession>('browser',hash(owner.cookies.get('kanvas')!)))!,original=b.authenticatedAt;b.authenticatedAt=Date.now()-86400000;await h.runtime.store.put('browser',b);expect((await owner.request('POST',path,{confirm:true})).status).toBe(403);b.authenticatedAt=original;await h.runtime.store.put('browser',b);
 success(await owner.request('POST',path,{confirm:true}));const claim=await h.runtime.store.get<any>('native-screen-claim',source.deviceId);claim.expiresAt=Date.now()-1;await h.runtime.store.put('native-screen-claim',claim);expect(success(await invoke(source,'settings')).replacementDeviceId).toBeUndefined();
});

it('native display receiver resolves selected phone gestures but cannot initiate, forge a receiver, cross targets or survive retarget',async()=>{
 h=await startHarness();const {owner,session,display,source}=await temporaryScreen(),approved=success(await owner.request<any>('POST','/api/native/devices/'+source.deviceId+'/authorize-screen',{confirm:true})),d={...source,deviceId:approved.deviceId},viewer=h.browser();
 await owner.submit(session.id,[display.id],{version:1,template:'fact',data:{text:'Native semantic target'}});success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));
 const controller=new AbortController(),stream=await viewer.raw('/api/sessions/'+session.id+'/events?displayId='+display.id+'&tabId=native-pointer',{},{signal:controller.signal});expect(stream.status).toBe(200);const reader=stream.body!.getReader();let text='',receiverId='';while(!receiverId){text+=new TextDecoder().decode((await reader.read()).value);receiverId=/event: pointer-receiver\ndata: .*"receiverId":"([^"]+)"/.exec(text)?.[1]??'';}
 const path='/api/sessions/'+session.id+'/displays/'+display.id+'/remote-pointer',geometry={revision:1,width:1200,height:800,scale:1,scroll:[]},motion={revision:1,x:.4,y:.6,action:'tap',receiverId,sentAt:Date.now()};
 success(await viewer.request('POST',path+'/geometry/'+receiverId,geometry));denied(await viewer.request('POST',path+'/geometry/'+receiverId,geometry,{origin:'https://evil.test'}));denied(await viewer.request('POST',path+'/geometry/'+randomUUID(),geometry));denied(await viewer.request('POST',path,motion),[401]);
 let requestId='';const off=h.runtime.service.onEvent(e=>{if(e.type==='remote-pointer')requestId=(e.data as any).requestId;});success(await owner.request('POST',path,motion));expect(requestId).toBeTruthy();
 const response={receiverId,revision:1,anchor:{kind:'point',x:.4,y:.6},target:{label:'Native renderer semantic target'}};
 const second=await enroll(owner,'tv'),imposter=h.browser();success(await imposter.request('POST','/api/native/prove',await proof(second,'bootstrap')));denied(await imposter.request('POST',path+'/'+requestId,response));
 success(await viewer.request('POST',path+'/'+requestId,response));expect((await viewer.request('POST',path+'/'+requestId,response)).status).toBe(404);
 expect((await h.runtime.service.pointing.forAgent({userId:owner.user!.id},'native-pointer',session.id) as any).events[0].target.label).toBe('Native renderer semantic target');
 denied(await viewer.request('GET','/api/sessions/'+session.id+'/decisions'),[401]);denied(await viewer.request('POST','/api/sessions/'+session.id+'/pointing',{enabled:false,confirm:true}),[401]);
 const next=await owner.display(session.id);success(await owner.request('PATCH','/api/native/devices/'+d.deviceId+'/target',{sessionId:session.id,displayId:next.id,expectedVersion:0,confirm:true}));denied(await viewer.request('POST',path+'/geometry/'+receiverId,geometry));controller.abort();off();
});

it('revalidates native notifications per provider invocation and removes content when current privacy changes',async()=>{
 const payloads:NativeEnvelope[]=[];h=await startHarness({nativeOptions:{transport:{send:async(_token,p)=>{payloads.push(p);return{id:'receipt'};}}}});const owner=await h.account(),one=await enroll(owner),two=await enroll(owner);for(const [i,d]of [one,two].entries())success(await invoke(d,'register-push',{token:'native-revalidation-token-'+i}));
 const n={...notice(owner.user!.id),notificationContent:true,notification:{title:'PRIVATE',body:'PRIVATE BODY'}};let calls=0;await h.runtime.native.push.notify(n,async()=>++calls===1?n:undefined);expect(payloads).toHaveLength(0);
 calls=0;await h.runtime.native.push.notify(n,async()=>{calls++;return {...n,notificationContent:calls===1};});expect(payloads).toHaveLength(2);expect(payloads.every(p=>p.body==='Open Kanvas to review this request.')).toBe(true);
});

it('native PiP reads only the current host attached same-session source and never grants source access or mutation',async()=>{
 h=await startHarness();const {owner,session,display,source}=await temporaryScreen(),approved=success(await owner.request<any>('POST','/api/native/devices/'+source.deviceId+'/authorize-screen',{confirm:true})),d={...source,deviceId:approved.deviceId},viewer=h.browser(),inset=await owner.display(session.id);
 await owner.submit(session.id,[inset.id],{version:1,template:'fact',data:{text:'PiP source'}});const host=await h.runtime.store.get<any>('display',display.id);host.pictureInPicture={sourceDisplayId:inset.id,position:'bottom-right',width:.3};await h.runtime.store.put('display',host);success(await viewer.request('POST','/api/native/prove',await proof(d,'bootstrap')));
 const path='/api/sessions/'+session.id+'/displays/'+display.id+'/picture-in-picture';expect(success(await viewer.request<any>('GET',path)).source.id).toBe(inset.id);denied(await viewer.request('GET','/api/sessions/'+session.id+'/displays/'+inset.id));denied(await viewer.request('POST',path,{sourceDisplayId:inset.id}),[401,404]);denied(await viewer.request('GET','/api/sessions/'+session.id+'/decisions'),[401]);
 const other=await owner.session(),foreign=await owner.display(other.id);host.pictureInPicture.sourceDisplayId=foreign.id;await h.runtime.store.put('display',host);expect(success(await viewer.request('GET',path))).toBeNull();await h.runtime.native.revoke(owner.user!.id,d.deviceId);expect((await viewer.request('GET',path)).status).toBe(401);
});
