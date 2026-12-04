import {afterEach,expect,it} from 'vitest';
import {generateKeyPairSync,randomUUID,sign} from 'node:crypto';
import {startHarness,success,type Harness,type Browser} from './harness';
import {hash,type BrowserSession} from '../../src/server/auth';
import {loginRead,loginDecide} from '../../src/server/device-login';
import {nativeSigningText} from '../../src/server/native-devices';
import {appAuthTools} from '../../src/server/browser-auth';
let h:Harness;const retained:Harness[]=[];afterEach(async()=>{await h?.close();for(const r of retained.splice(0))await r.close();});
const principal=(b:Browser)=>({userId:b.user!.id,browserId:hash(b.cookies.get('kanvas')!)});
const key=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({type:'spki',format:'der'}).toString('base64');
async function bind(b:Browser,installationId=randomUUID()){return success(await b.request<any>('POST','/api/native/enroll',{publicKey:key(),installationId,type:'phone',name:'Kanvas Android',model:'Pixel 10',confirm:true}));}
const ua={'user-agent':'Android KanvasNative/1 (phone)'};
it('native code request permits only explicitly confirmed full-account approval',async()=>{
 h=await startHarness();const owner=await h.account(),app=h.browser(),session=await owner.session(),p=principal(owner);
 const requested=success(await app.request<any>('POST','/api/login/request',{}, {headers:ua}));expect(requested.nativeApp).toBe(true);expect(requested.permissions).toEqual(['Full account access to the native app']);
 const review=await loginRead(h.runtime.service,p,{code:requested.code});expect(review.instruction).toContain('full-account access only');
 await expect(loginDecide(h.runtime.service,p,{code:requested.code,approvalToken:review.approvalToken,approve:true,confirm:true,scope:'session',sessionId:session.id})).rejects.toMatchObject({code:'FORBIDDEN'});
 const again=await loginRead(h.runtime.service,p,{code:requested.code});await loginDecide(h.runtime.service,p,{code:requested.code,approvalToken:again.approvalToken,approve:true,confirm:true,scope:'account'});
 expect(success(await app.request<any>('POST','/api/login/claim',{}, {headers:ua})).viewerUrl).toBe('/');const me=success(await app.request<any>('GET','/api/auth/me'));expect(me.user.id).toBe(owner.user!.id);expect(me.viewOnly).not.toBe(true);
});
it('native sign-in survives a server restart with the same normal persistent browser cookie',async()=>{
 h=await startHarness();const owner=await h.account(),app=h.browser(),p=principal(owner),request=success(await app.request<any>('POST','/api/login/request',{}, {headers:ua})),review=await loginRead(h.runtime.service,p,{code:request.code});
 await loginDecide(h.runtime.service,p,{code:request.code,approvalToken:review.approvalToken,approve:true,confirm:true});success(await app.request('POST','/api/login/claim',{}, {headers:ua}));const me=success(await app.request<any>('GET','/api/auth/me'));app.csrf=me.csrfToken;app.user=me.user;const d=await bind(app),cookies=new Map(app.cookies),db=h.database,old=h;
 await old.shutdown();retained.push(old);h=await startHarness({database:db});const restarted=h.browser();for(const [n,v] of cookies)restarted.cookies.set(n,v);expect(success(await restarted.request<any>('GET','/api/auth/me')).user.id).toBe(owner.user!.id);expect((await h.runtime.native.current(d.deviceId)).ownerId).toBe(owner.user!.id);
});
it('app MCP operations discover metadata and revoke only selected app browser sign-ins',async()=>{
 h=await startHarness();const app=await h.account(),d=await bind(app),p=principal(app);const other=h.browser();const b=await h.runtime.auth.issueBrowser(p.userId,{cookie:(n:string,v:string)=>other.cookies.set(n,v)} as any);other.csrf=b.csrf;other.user=app.user;
 expect(appAuthTools.map(t=>t.name)).toEqual(['kanvas.app.auth.list','kanvas.app.auth.revoke']);const list=await h.runtime.service.execute('kanvas.app.auth.list',{},p) as any;expect(list.browsers).toHaveLength(1);expect(list.browsers[0].nativeApp).toMatchObject({name:'Kanvas Android',model:'Pixel 10'});expect(JSON.stringify(list)).not.toContain(app.cookies.get('kanvas')!);
 await h.runtime.service.execute('kanvas.app.auth.revoke',{browserSessionId:list.browsers[0].id,confirm:true,requestId:randomUUID()},principal(other));expect((await app.request('GET','/api/auth/me')).status).toBe(401);await expect(h.runtime.native.current(d.deviceId)).rejects.toThrow();expect((await other.request('GET','/api/auth/me')).status).toBe(200);
});
it('app management cannot revoke an ordinary browser or foreign account and all excludes ordinary browsers',async()=>{
 h=await startHarness();const owner=await h.account(),foreign=await h.account(),d=await bind(owner),p=principal(owner),ordinary=h.browser();const b=await h.runtime.auth.issueBrowser(p.userId,{cookie:(n:string,v:string)=>ordinary.cookies.set(n,v)} as any);ordinary.user=owner.user;ordinary.csrf=b.csrf;
 await expect(h.runtime.service.browserAuth.revoke(p,{browserSessionId:b.publicId,confirm:true,requestId:randomUUID()},true)).rejects.toMatchObject({code:'NOT_FOUND'});
 const list=await h.runtime.service.browserAuth.list(p,{},true);await expect(h.runtime.service.browserAuth.revoke(principal(foreign),{browserSessionId:list.browsers[0].id,confirm:true,requestId:randomUUID()},true)).rejects.toMatchObject({code:'NOT_FOUND'});
 await h.runtime.service.browserAuth.revoke(principal(ordinary),{all:true,confirm:true,requestId:randomUUID()},true);expect((await ordinary.request('GET','/api/auth/me')).status).toBe(200);await expect(h.runtime.native.current(d.deviceId)).rejects.toThrow();
});
it('stable native installation and window metadata reuse one device but never merge accounts',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),payload={installationId:'stable-installation',windowId:'native-window',nativeApp:{name:'Kanvas Android',model:'Pixel 10',platform:'phone'},clientVersion:'0.45.0'};
 const first=success(await owner.request<any>('POST','/api/devices/register',payload)),again=success(await owner.request<any>('POST','/api/devices/register',payload)),foreign=success(await other.request<any>('POST','/api/devices/register',payload));expect(first.id).toBe(again.id);expect(first.window.id).toBe(again.window.id);expect(first.nativeApp.model).toBe('Pixel 10');expect(first.context.browser).toBe('Kanvas Android');expect(foreign.id).not.toBe(first.id);
 expect((await h.browser().request('POST','/api/devices/register',payload)).status).toBe(401);expect((await other.request('GET','/api/devices/'+first.id+'/events')).status).toBe(404);
});
it('a copied installation ID cannot bind an old capability to a new sign-in or keep it alive',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),d=await bind(owner,'same-installation'),p=principal(owner),old=(await h.runtime.store.get<BrowserSession>('browser',p.browserId))!;
 const second=await bind(other,'same-installation');expect(second.deviceId).not.toBe(d.deviceId);expect((await h.runtime.native.current(d.deviceId)).ownerId).toBe(p.userId);
 old.absoluteExpiresAt=Date.now()-1;await h.runtime.store.put('browser',old);await expect(h.runtime.native.current(d.deviceId)).rejects.toThrow();expect((await h.runtime.native.current(second.deviceId)).ownerId).toBe(other.user!.id);
});
it('replacing an app browser sign-in revokes the old binding without authenticating by installation ID',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),d=await bind(owner),cookie=owner.cookies.get('kanvas')!;
 await h.runtime.auth.issueBrowser(other.user!.id,{cookie:()=>{}} as any,undefined,{cookies:{kanvas:cookie},get:()=>''} as any);await expect(h.runtime.native.current(d.deviceId)).rejects.toThrow();expect(await h.runtime.store.get('browser',hash(cookie))).toBeUndefined();
});

it('key possession under a new cookie retires stale grants, push and actions after cleared-cookie account change',async()=>{
 const deliveries:unknown[]=[];h=await startHarness({nativeOptions:{transport:{send:async(_t,p)=>{deliveries.push(p);return{id:'receipt'};}}}});
 const old=await h.account(),next=await h.account(),keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),spki=keys.publicKey.export({type:'spki',format:'der'}).toString('base64'),token='stable-physical-installation-token';
 const enroll=async(b:Browser)=>success(await b.request<any>('POST','/api/native/enroll',{publicKey:spki,installationId:'stable-id',type:'phone',name:'App',confirm:true}));
 const proof=async(b:Browser,d:any,purpose:string,payload:Record<string,unknown>,privateKey=keys.privateKey)=>{
  const digest=hash(JSON.stringify(payload)),c=success(await b.request<any>('GET','/api/native/challenge?'+new URLSearchParams({deviceId:d.deviceId,purpose,digest})));
  return b.request('POST','/api/native/prove',{deviceId:d.deviceId,challengeId:c.challengeId,purpose,payload,signature:sign('sha256',Buffer.from(nativeSigningText({id:c.challengeId,nonce:c.nonce,purpose,digest})),privateKey).toString('base64')});
 };
 const one=await enroll(old);success(await proof(old,one,'register-push',{token}));await h.runtime.store.put('native-action',{id:'stale-action',deviceId:one.deviceId});
 old.cookies.clear();const two=await enroll(next);
 expect((await h.runtime.native.current(one.deviceId)).ownerId).toBe(old.user!.id);
 expect((await proof(next,two,'settings',{},generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey)).status).toBe(401);
 expect((await h.runtime.native.current(one.deviceId)).ownerId).toBe(old.user!.id);
 success(await proof(next,two,'settings',{}));await expect(h.runtime.native.current(one.deviceId)).rejects.toThrow();
 expect(await h.runtime.store.get('native-registration',one.deviceId)).toBeUndefined();expect(await h.runtime.store.get('native-action','stale-action')).toBeUndefined();
 success(await proof(next,two,'register-push',{token}));
 await h.runtime.native.push.notify({ownerId:old.user!.id,sessionId:'old-session',displayId:'old-display',itemId:'old-item',revision:1,deadlineAt:Date.now()+60000,kind:'decision',actions:[],notificationContent:true,notification:{body:'OLD_ACCOUNT_PRIVATE'}});
 expect(deliveries).toEqual([]);expect((await h.runtime.native.current(two.deviceId)).ownerId).toBe(next.user!.id);
});
