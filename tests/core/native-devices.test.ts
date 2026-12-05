import {afterEach,expect,it,vi} from 'vitest';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {startHarness,success,denied,PNG,type Harness,type Browser} from './harness';
import {AppError} from '../../src/server/store.js';
import {hash,type BrowserSession} from '../../src/server/auth.js';
import {nativeSigningText,type NativeDevice} from '../../src/server/native-devices.js';
import {fcmTransport,notificationEnvelope,type NativeEnvelope,type NativeNotification} from '../../src/server/native-push.js';
let h:Harness;afterEach(async()=>{await h?.close();});
function key(){const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'});return {...k,spki:k.publicKey.export({format:'der',type:'spki'}).toString('base64')};}
async function enroll(b:Browser,type='phone'){const k=key(),d=success(await b.request<any>('POST','/api/native/enroll',{publicKey:k.spki,type,name:'Test device',installationId:randomUUID(),confirm:true}));return {...k,...d,browser:b};}
async function proof(d:any,purpose:string,payload:any={}){const digest=hash(JSON.stringify(payload));const c=success(await d.browser.request<any>('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose,digest})));return {deviceId:d.deviceId,challengeId:c.challengeId,purpose,payload,signature:sign('sha256',Buffer.from(nativeSigningText({id:c.challengeId,nonce:c.nonce,purpose,digest})),d.privateKey).toString('base64')};}
async function invoke(d:any,purpose:string,payload:any={}){return d.browser.request<any>('POST','/api/native/prove',await proof(d,purpose,payload));}
const notice=(ownerId:string):NativeNotification=>({ownerId,sessionId:'session',displayId:'display',itemId:'item',revision:7,deadlineAt:Date.now()+300000,kind:'decision',actions:['approved','denied']});
it('requires explicit current browser consent and CSRF, restricts P256 and owner device management',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),k=key(),a={publicKey:k.spki,type:'phone',name:'Phone',installationId:randomUUID(),confirm:true};
 denied(await owner.request('POST','/api/native/enroll',a,{csrf:null}));expect((await owner.request('POST','/api/native/enroll',{...a,confirm:false})).status).toBe(400);
 const wrong=generateKeyPairSync('ec',{namedCurve:'secp384r1'}).publicKey.export({format:'der',type:'spki'}).toString('base64');expect((await owner.request('POST','/api/native/enroll',{...a,publicKey:wrong})).status).toBe(400);
 const d=await enroll(owner);denied(await other.request('DELETE','/api/native/devices/'+d.deviceId));denied(await owner.request('DELETE','/api/native/devices/'+d.deviceId,undefined,{csrf:null}));
 const list=success(await owner.request<any>('GET','/api/native/devices'));expect(list.devices).toHaveLength(1);expect(JSON.stringify(list)).not.toContain(d.spki);
 const browserId=hash(owner.cookies.get('kanvas')!);const b=(await h.runtime.store.get<BrowserSession>('browser',browserId))!;b.expiresAt=Date.now()-1;await h.runtime.store.put('browser',b);
 expect((await owner.request('POST','/api/native/enroll',a)).status).toBe(401);await expect(proof(d,'settings')).rejects.toThrow();
});
it('binds proof to nonce, payload digest, purpose and device; consumes once with concurrent replay',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),other=await enroll(owner);const p=await proof(d,'settings');
 expect((await d.browser.request('POST','/api/native/prove',{...p,payload:{bootEnabled:true}})).status).toBe(401);
 expect((await d.browser.request('POST','/api/native/prove',{...p,purpose:'share'})).status).toBe(401);
 expect((await d.browser.request('POST','/api/native/prove',{...p,deviceId:other.deviceId})).status).toBe(401);
 const outcomes=await Promise.all([d.browser.request('POST','/api/native/prove',p),d.browser.request('POST','/api/native/prove',p)]);expect(outcomes.map(x=>x.status).sort()).toEqual([200,401]);
 const expired=await proof(d,'settings'),c=await h.runtime.store.get<any>('native-challenge',expired.challengeId);c.expiresAt=Date.now()-1;await h.runtime.store.put('native-challenge',c);expect((await d.browser.request('POST','/api/native/prove',expired)).status).toBe(401);
 const bad=await proof(d,'set-settings',{bootEnabled:true});expect((await d.browser.request('POST','/api/native/prove',bad)).status).toBe(403);expect((await d.browser.request('POST','/api/native/prove',bad)).status).toBe(401);
});
it('denies grants on per-device/account revocation and absent accounts',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),d2=await enroll(owner);const p=await proof(d,'settings');success(await owner.request('DELETE','/api/native/devices/'+d.deviceId));expect((await d.browser.request('POST','/api/native/prove',p)).status).toBe(401);
 success(await owner.request('DELETE','/api/native/devices'));await expect(proof(d2,'settings')).rejects.toThrow();
 const d3=await enroll(owner),p3=await proof(d3,'settings');await h.runtime.store.db.prepare('DELETE FROM users WHERE id=?').run(owner.user!.id);expect((await d.browser.request('POST','/api/native/prove',p3)).status).toBe(401);
});
it('rejects restricted phone and TV capability enrollment without upgrading the browser',async()=>{
 h=await startHarness();const owner=await h.account(),session=await owner.session(),guest=h.browser();const b=await h.runtime.auth.issueBrowser(owner.user!.id,{cookie:(n:string,v:string)=>guest.cookies.set(n,v)} as any,{scopedSessionId:session.id});guest.csrf=b.csrf;for(const type of ['phone','tv'])expect((await guest.request('POST','/api/native/enroll',{publicKey:key().spki,type,name:'App',installationId:randomUUID(),confirm:true})).status).toBe(403);expect((await h.runtime.store.get<BrowserSession>('browser',b.id))!.scopedSessionId).toBe(session.id);
});

it('never mints a native viewer cookie or accepts bootstrap as authentication',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner);expect((await owner.request('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose:'bootstrap',digest:hash('{}')}))).status).toBe(400);const stranger=h.browser();stranger.cookies.set('kanvas-native',d.deviceId+'.anything');expect((await stranger.request('GET','/api/auth/me')).status).toBe(401);expect((await stranger.request('GET','/api/sessions')).status).toBe(401);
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


it('legacy paired and owner-view grants fail closed without automatic upgrade',async()=>{
 h=await startHarness();const owner=await h.account();for(const legacy of [{},{pairingId:'old'},{screenOnly:true,type:'tv'}]){const id=randomUUID();await h.runtime.store.put('native-device',{id,ownerId:owner.user!.id,publicKey:key().spki,type:'phone',name:'Legacy',createdAt:new Date().toISOString(),expiresAt:Date.now()+86400000,bootEnabled:false,...legacy});await expect(h.runtime.native.current(id)).rejects.toMatchObject({code:'NATIVE_UNAUTHORIZED'});expect((await h.runtime.store.get<any>('native-device',id)).browserId).toBeUndefined();}
});

it('expired normal sign-in invalidates all retained native proof without extending lifetime',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),p=await proof(d,'settings');const b=(await h.runtime.store.get<BrowserSession>('browser',hash(owner.cookies.get('kanvas')!)))!;b.expiresAt=Date.now()-1;await h.runtime.store.put('browser',b);expect((await owner.request('POST','/api/native/prove',p)).status).toBe(401);await expect(h.runtime.native.current(d.deviceId)).rejects.toThrow();
});

it('expires bounded action tokens, preserves item revision CAS and limits challenge exhaustion',async()=>{
 const payloads:NativeEnvelope[]=[],answer=vi.fn(async()=>{throw new AppError('REVISION_CONFLICT','changed',409);});
 h=await startHarness({nativeOptions:{transport:{send:async(_t,p)=>{payloads.push(p);return {id:'receipt'};}},answer}});const owner=await h.account(),d=await enroll(owner);success(await invoke(d,'register-push',{token:'registration-token-abcdefghijklmn'}));await h.runtime.native.push.notify({...notice(owner.user!.id),sessionId:(await owner.session()).id});
 expect((await invoke(d,'action',{token:payloads[0].actionToken,outcome:'approved'})).status).toBe(409);expect(answer).toHaveBeenCalledOnce();
 const grant=await h.runtime.store.get<any>('native-action',hash(payloads[0].actionToken!));expect(grant.usedAt).toBeUndefined();grant.expiresAt=Date.now()-1;await h.runtime.store.put('native-action',grant);
 expect((await invoke(d,'action',{token:payloads[0].actionToken,outcome:'approved'})).status).toBe(409);expect(answer).toHaveBeenCalledOnce();
 for(let i=0;i<10;i++)await proof(d,'settings');const result=await d.browser.request('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose:'settings',digest:hash('{}')}));expect(result.status).toBe(429);
});


it('cookie removal and changed account cannot use an otherwise valid installation key',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),d=await enroll(owner),p=await proof(d,'settings');for(const client of [h.browser(),other]){expect((await client.request('POST','/api/native/prove',p)).status).toBe(401);expect((await client.request('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose:'settings',digest:hash('{}')}))).status).toBe(401);}expect(success(await owner.request<any>('POST','/api/native/prove',p)).deviceId).toBe(d.deviceId);
});

it('rejects foreign origin enrollment, unknown purposes, invalid signatures and expired device grants',async()=>{
 h=await startHarness();const owner=await h.account(),k=key();expect((await owner.request('POST','/api/native/enroll',{publicKey:k.spki,type:'phone',name:'Phone',installationId:randomUUID(),confirm:true},{origin:'https://evil.test'})).status).toBe(403);
 const d=await enroll(owner);expect((await d.browser.request('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose:'owner-token',digest:hash('{}')}))).status).toBe(400);
 const p=await proof(d,'settings');expect((await d.browser.request('POST','/api/native/prove',{...p,signature:sign('sha256',Buffer.from('wrong'),key().privateKey).toString('base64')})).status).toBe(401);
 const record=(await h.runtime.store.get<NativeDevice>('native-device',d.deviceId))!;record.expiresAt=Date.now()-1;await h.runtime.store.put('native-device',record);expect((await d.browser.request('POST','/api/native/prove',p)).status).toBe(401);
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
 success(await owner.request('DELETE','/api/native/devices/'+d.deviceId));expect((await d.browser.request('POST','/api/native/prove',signed)).status).toBe(401);expect(answer).not.toHaveBeenCalled();expect((await h.runtime.native.push.notify(notice(owner.user!.id))).sent).toBe(0);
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
it('removed durable-screen authorization endpoint cannot create another pairing mode',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner,'tv');expect((await owner.request('POST','/api/native/devices/'+d.deviceId+'/authorize-screen',{confirm:true})).status).toBe(404);expect(success(await invoke(d,'settings')).scope).toBe('account-sign-in');
});

it('removed native target selector cannot retarget account access',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner,'tv');expect((await owner.request('PATCH','/api/native/devices/'+d.deviceId+'/target',{confirm:true,sessionId:'x',displayId:'y',expectedVersion:0})).status).toBe(404);expect((await h.runtime.native.current(d.deviceId)).sessionId).toBeUndefined();
});

it('bound normal browser revocation cancels native registration and pending proof',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner),p=await proof(d,'settings');success(await invoke(d,'register-push',{token:'registered-token-abcdefghijklmnop'}));await h.runtime.auth.revokeBrowser(hash(owner.cookies.get('kanvas')!));expect(await h.runtime.store.get('native-registration',d.deviceId)).toBeUndefined();expect((await owner.request('POST','/api/native/prove',p)).status).toBe(401);expect((await h.runtime.store.get<NativeDevice>('native-device',d.deviceId))!.revokedAt).toBeTruthy();
});

it('stable installation IDs and copied public keys alone never authenticate native calls',async()=>{
 h=await startHarness();const owner=await h.account(),d=await enroll(owner);const attacker=h.browser();expect((await attacker.request('POST','/api/native/enroll',{publicKey:d.spki,type:'phone',name:'Spoof',installationId:'copied',confirm:true})).status).toBe(401);expect((await owner.request('POST','/api/native/prove',{deviceId:d.deviceId,installationId:'copied'})).status).toBe(400);await expect(h.runtime.native.current('copied')).rejects.toThrow();
});

it('normal full-account TV uses normal viewer routes without a native-only receiver bypass',async()=>{
 h=await startHarness();const owner=await h.account(),session=await owner.session(),display=await owner.display(session.id),d=await enroll(owner,'tv');expect((await owner.detail(session.id)).session.id).toBe(session.id);const viewer=h.browser();viewer.cookies.set('kanvas-native',d.deviceId+'.legacy');expect((await viewer.request('POST','/api/sessions/'+session.id+'/displays/'+display.id+'/remote-pointer/geometry/forged',{})).status).toBe(401);
});

it('revalidates native notifications per provider invocation and removes content when current privacy changes',async()=>{
 const payloads:NativeEnvelope[]=[];h=await startHarness({nativeOptions:{transport:{send:async(_token,p)=>{payloads.push(p);return{id:'receipt'};}}}});const owner=await h.account(),one=await enroll(owner),two=await enroll(owner);for(const [i,d]of [one,two].entries())success(await invoke(d,'register-push',{token:'native-revalidation-token-'+i}));
 const n={...notice(owner.user!.id),notificationContent:true,notification:{title:'PRIVATE',body:'PRIVATE BODY'}};let calls=0;await h.runtime.native.push.notify(n,async()=>++calls===1?n:undefined);expect(payloads).toHaveLength(0);
 calls=0;await h.runtime.native.push.notify(n,async()=>{calls++;return {...n,notificationContent:calls===1};});expect(payloads).toHaveLength(2);expect(payloads.every(p=>p.body==='Open Kanvas to review this request.')).toBe(true);
});

it('legacy native cookie cannot read PiP or private session data',async()=>{
 h=await startHarness();const owner=await h.account(),session=await owner.session(),display=await owner.display(session.id),d=await enroll(owner),viewer=h.browser();viewer.cookies.set('kanvas-native',d.deviceId+'.legacy');for(const path of ['/api/sessions','/api/sessions/'+session.id,'/api/sessions/'+session.id+'/displays/'+display.id+'/picture-in-picture'])expect((await viewer.request('GET',path)).status).toBe(401);
});
