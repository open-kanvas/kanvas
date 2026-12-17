import {afterEach,expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,type Harness} from './harness.js';
import {eventContext,eventProperties,markFailure,requestFailureProperties,recordHttpOperation} from '../../src/server/raw-events.js';
import {safeTelemetryCode} from '../../src/server/telemetry-reasons.js';
import {AppError,Store} from '../../src/server/store.js';
let h:Harness;
afterEach(async()=>{vi.restoreAllMocks();await h?.close();});
const events=async()=> (await h.runtime.store.query("SELECT operation,status,properties FROM events WHERE event_type='http.request' ORDER BY occurred_at")).rows;
// Event rows are written after the response. Allow for a busy host.
const reason=async(code:string)=>{await vi.waitFor(async()=>expect((await events()).some(e=>e.properties.errorCode===code)).toBe(true),{timeout:5000,interval:20});return (await events()).find(e=>e.properties.errorCode===code)!;};
it('accepts exact known codes only and never infers a cause from status',()=>{
 for(const secret of ['SECRET_TOKEN_ABC','Bearer private','https://secret/?token=x','INVALID_TOKEN\n','invalid_token',{},500])expect(safeTelemetryCode(secret)).toBeUndefined();
 expect(eventProperties({code:'NAVIGATION_UNSUPPORTED',errorCode:'SECRET_TOKEN_ABC',documentId:'private',requestId:'secret',stack:'private',message:'secret'})).toEqual({code:'NAVIGATION_UNSUPPORTED'});
 expect(requestFailureProperties(200,{})).toEqual({});
 expect(requestFailureProperties(500,{failure:{errorCode:'SECRET_TOKEN_ABC',reasonKind:'known'},limitLayer:'SECRET_TOKEN_ABC'})).toEqual({errorCode:'UNKNOWN_REASON',reasonKind:'unknown'});
 expect(requestFailureProperties(401,{})).toEqual({errorCode:'UNKNOWN_REASON',reasonKind:'unknown'});
 eventContext.run({correlationId:randomUUID()},()=>{markFailure('AUTH_CHALLENGE');expect(requestFailureProperties(401)).toMatchObject({errorCode:'AUTH_CHALLENGE',reasonKind:'expected'});});
 expect(recordHttpOperation('api',404,'GET /api/picker/:id')).toBe(true);
 expect(recordHttpOperation('api',500,'POST /in/:token')).toBe(false);
});
it('persists actual HTTP reasons and opaque correlations without changing responses',async()=>{
 h=await startHarness();const b=h.browser();
 const ok=await b.raw('/healthz');expect(ok.status).toBe(200);await ok.text();
 expect((await b.raw('/mcp')).status).toBe(401);
 expect((await b.raw('/mcp',{headers:{authorization:'Bearer SECRET_TOKEN_ABC','x-request-id':'SECRET_TOKEN_ABC'}})).status).toBe(401);
 const missing=await b.request('GET','/private-SECRET_TOKEN_ABC?token=SECRET_TOKEN_ABC');expect(missing.status).toBe(404);expect(missing.error?.code).toBe('NOT_FOUND');
 const invalid=await b.raw('/oauth/token',{method:'POST',headers:{'content-type':'application/json'},body:'{"grant_type":"unsupported"}'});expect(invalid.status).toBe(400);expect((await invalid.json()).error).toBe('unsupported_grant_type');
 const fail=vi.spyOn(h.runtime.auth,'browser').mockRejectedValue(new Error('SECRET_TOKEN_ABC'));
 const unexpected=await b.request('GET','/api/auth/me');expect(unexpected.status).toBe(500);expect(unexpected.error?.code).toBe('INTERNAL_ERROR');fail.mockRestore();
 expect((await reason('AUTH_CHALLENGE')).properties.reasonKind).toBe('expected');
 for(const code of ['INVALID_TOKEN','ROUTE_NOT_FOUND','OAUTH_UNSUPPORTED_GRANT_TYPE','INTERNAL_ERROR'])expect((await reason(code)).properties.reasonKind).toBe('known');
 await vi.waitFor(async()=>expect((await events()).some(e=>e.operation==='GET /healthz')).toBe(true));
 const rows=await events();expect(rows.find(e=>e.operation==='GET /healthz')!.properties.errorCode).toBeUndefined();
 expect(new Set(rows.map(e=>e.properties.correlationId)).size).toBe(rows.length);
 expect(JSON.stringify(rows)).not.toContain('SECRET_TOKEN_ABC');
 for(const row of rows)expect(row.properties.correlationId).toMatch(/^[a-f0-9-]{36}$/);
 // Close and reopen the same isolated database: append-only facts survive process lifetime.
 await h.shutdown();const reopened=new Store(h.database);await reopened.ready;
 try{expect((await reopened.query("SELECT count(*) AS n FROM events WHERE event_type='http.request'")).rows[0].n).toBe(rows.length);}finally{await reopened.close();}
});
it('retains immutable transition and invocation IDs and rejects unknown code payloads',async()=>{
 h=await startHarness();const store=h.runtime.store,id=randomUUID(),updateId=randomUUID();
 await store.put('lifecycle',{id,updateId,stage:'render.failed',code:'NAVIGATION_UNSUPPORTED'});
 await store.put('lifecycle',{id,updateId,stage:'render.prepared',code:'SECRET_TOKEN_ABC'});
 const rows=(await store.query("SELECT properties FROM events WHERE event_type='document.lifecycle' ORDER BY occurred_at")).rows;
 expect(rows.map(r=>r.properties)).toEqual([expect.objectContaining({documentId:id,updateId,code:'NAVIGATION_UNSUPPORTED',stage:'render.failed'}),expect.objectContaining({documentId:id,updateId,stage:'render.prepared'})]);
 expect(rows[1].properties.code).toBeUndefined();
 await store.put('navigation-ack',{id:'internal-composite-key',status:'failed',code:'NAVIGATION_UNSUPPORTED'});
 const ack=(await store.query("SELECT properties FROM events WHERE event_type='document.navigation-ack'")).rows[0].properties;
 expect(ack.documentId).toMatch(/^sha256:[a-f0-9]{64}$/);expect(JSON.stringify(ack)).not.toContain('internal-composite-key');
 const owner=await h.account(),invocationId=randomUUID();
 await h.runtime.service.recordToolCall({userId:owner.user!.id},{id:invocationId,tool:'kanvas_discover',operation:'discovery',timestamp:new Date().toISOString(),status:'failed',durationMs:1,rawOnly:true,errorCode:'INVALID_ARGUMENT'});
 expect((await store.query("SELECT properties FROM events WHERE event_type='tool.call'")).rows[0].properties).toMatchObject({invocationId,errorCode:'INVALID_ARGUMENT'});
});
it('records real login and auth limiter decisions with their layers',async()=>{
 h=await startHarness();const b=h.browser();
 // Creation is rate-limited; proof-bound recovery is not a new allocation.
 for(let i=0;i<10;i++)expect((await h.browser().request('POST','/api/login/request',{})).status).toBe(200);
 expect((await b.request('POST','/api/login/request',{})).status).toBe(429);
 expect((await reason('RATE_LIMITED')).properties.limitLayer).toBe('login-create');
 for(let i=0;i<30;i++)expect((await b.request('POST','/api/auth/login',{})).status).toBe(401);
 expect((await b.request('POST','/api/auth/login',{})).status).toBe(429);
 expect((await reason('RATE_LIMIT')).properties.limitLayer).toBe('auth');
});
it('makes dropped recording visible without changing successful or failed HTTP responses',async()=>{
 h=await startHarness();const before=h.runtime.telemetryRecordingHealth().http;
 vi.spyOn(h.runtime.service.accounts,'recordRequest').mockRejectedValue(new Error('SECRET_TOKEN_ABC'));
 expect((await h.browser().raw('/healthz')).status).toBe(200);
 expect((await h.browser().raw('/missing')).status).toBe(404);
 await vi.waitFor(()=>expect(h.runtime.telemetryRecordingHealth().http).toBe(before+2));
 expect(Object.keys(h.runtime.telemetryRecordingHealth())).toEqual(['http','tool']);
});

it('retains the global write limiter and unknown application codes without copying secrets',async()=>{
 h=await startHarness();const b=h.browser();
 const spy=vi.spyOn(h.runtime.auth,'browser').mockRejectedValue(new AppError('SECRET_TOKEN_ABC','secret',500));
 expect((await b.request('GET','/api/auth/me')).status).toBe(500);spy.mockRestore();
 expect((await reason('UNKNOWN_REASON')).properties.reasonKind).toBe('unknown');
 // Unknown non-MCP route has no domain mutations and exercises the real write limiter.
 // Global write throttling must retain its 429 through the MCP parser boundary.
 for(let i=0;i<600;i++)expect((await b.request('POST','/retired-test-route',{})).status).toBe(404);
 expect((await b.request('POST','/retired-test-route',{})).status).toBe(429);
 expect((await reason('RATE_LIMIT')).properties.limitLayer).toBe('write');
 const mcp=await b.request('POST','/mcp/signup',{});expect(mcp.status).toBe(429);expect(mcp.headers.get('retry-after')).toBe('60');
 await vi.waitFor(async()=>expect((await events()).filter(e=>e.properties.errorCode==='RATE_LIMIT').length).toBe(2));
 expect((await events()).filter(e=>e.properties.errorCode==='RATE_LIMIT').every(e=>e.properties.limitLayer==='write')).toBe(true);
 expect(JSON.stringify(await events())).not.toContain('SECRET_TOKEN_ABC');
},30000);
