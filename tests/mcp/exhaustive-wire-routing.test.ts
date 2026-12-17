import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {Client as LegacyClient} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport as LegacyTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {startHarness} from '../core/harness.js';
import {operationTable} from '../../src/server/mcp/operations.js';
// Only Date is fake. It keeps real time, so the admission window can move forward without a real 60 second sleep.
beforeEach(()=>{vi.useFakeTimers({toFake:['Date'],shouldAdvanceTime:true});});
const hs:any[]=[],clients:any[]=[];afterEach(async()=>{for(const c of clients.splice(0))await c.close();for(const h of hs.splice(0))await h.close();vi.useRealTimers();});
async function setup(){const h=await startHarness();hs.push(h);const owner=await h.account(),other=await h.account(),s=await owner.session('OWNER-PRIVATE-CANARY'),d=await owner.display(s.id);return {h,owner,other,s,d,service:h.runtime.service,p:{userId:owner.user!.id}};}
async function connect(h:any,user:string,era:string,scopes=['read','publish'],sessions?:string[]){const issued=await h.runtime.auth.issueToken(user,'Independent synthetic reviewer',scopes,sessions),headers={Authorization:'Bearer '+issued.value};let c:any;if(era==='modern'){c=new Client({name:'independent-review',version:'1'},{versionNegotiation:{mode:{pin:'2026-07-28'}}});await c.connect(new StreamableHTTPClientTransport(new URL('/mcp',h.baseUrl),{requestInit:{headers},fetch:quotaAwareFetch}));}else{c=new LegacyClient({name:'independent-review',version:'1'});await c.connect(new LegacyTransport(new URL('/mcp',h.baseUrl),{requestInit:{headers},fetch:quotaAwareFetch}));}clients.push(c);return {c,issued};}
// Do not raise/disable the real 600 unsafe requests/minute admission quota.
// Observe its exact 429 response, honor Retry-After on the server clock, then retry
// only this refused request. No domain operation has run at the pre-parser admission boundary.
let quotaResponses = 0;
const quotaAwareFetch: typeof fetch = async (input, init) => {
 const response = await fetch(input, init);
 if (response.status !== 429) return response;
 quotaResponses++;
 expect(response.headers.get('retry-after')).toBe('60');
 const rejected = await response.clone().json();
 expect(rejected).toMatchObject({jsonrpc:'2.0',id:null,error:{code:-32600}});
 expect(JSON.stringify(rejected)).not.toMatch(/Malformed|SECRET|OWNER-PRIVATE-CANARY/);
 return response;
};
const call=async(c:any,tool:string,op:string,args:any={})=>{
 const request=()=>c.callTool({name:tool,arguments:{operationId:op,arguments:args}});
 const before=quotaResponses;
 try{return await request();}catch(error){
  if(quotaResponses===before)throw error;
  // Back off between SDK calls, not inside its per-request timeout. Move the
  // server clock past the 60 second admission window instead of a real sleep.
  vi.setSystemTime(Date.now()+60_050);
  return await request();
 }
};
it.each(['modern','legacy'])('%s rejects all wrong group envelopes and foreign account access without state changes',async era=>{
 quotaResponses=0; const {h,owner,other,s,d,service,p}=await setup(),{c}=await connect(h,other.user!.id,era),tools=['kanvas_discover','kanvas_operate','kanvas_delete','kanvas_share'];
 const listed=(await c.listTools()).tools;expect(listed.map((x:any)=>x.name)).toEqual(tools);
 expect(listed.map((x:any)=>x.annotations)).toEqual([
  {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  {readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
  {readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:false},
  {readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true},
 ]);
 const before=await h.runtime.store.get('session',s.id,true);
 let refusals=0;for(const op of operationTable().values())for(const wrong of tools.filter(t=>t!==op.tool)){const r=await call(c,wrong,op.id,{});refusals++;expect(r.isError,op.id+' via '+wrong).toBe(true);if(wrong!=='kanvas_discover')expect(JSON.stringify(r),op.id+' via '+wrong).toContain(op.tool);}expect(refusals).toBe(operationTable().size * 3);expect(quotaResponses).toBe(1);
 for(const [tool,op,args] of [
 ['kanvas_operate','kanvas.session.state',{sessionId:s.id}],['kanvas_operate','kanvas.session.end',{sessionId:s.id}],
 ['kanvas_delete','kanvas.archive.create',{sessionId:s.id,resource:'display',targetId:d.id}],
 ['kanvas_delete','kanvas.archive.delete',{sessionId:s.id,resource:'display',targetId:d.id}],
 ['kanvas_share','kanvas.member.add',{sessionId:s.id,username:other.user!.username,role:'owner'}]]){const r=await call(c,tool as string,op as string,args);expect(r.isError).toBe(true);expect(JSON.stringify(r)).not.toContain('OWNER-PRIVATE-CANARY');}
 const discover=await c.callTool({name:'kanvas_discover',arguments:{}}),fallback=await call(c,'kanvas_operate','kanvas.discover',{});for(const r of [discover,fallback]){expect(r.isError).not.toBe(true);expect(JSON.stringify(r)).not.toContain('OWNER-PRIVATE-CANARY');}
 for(const name of ['kanvas_call','kanvas_read','kanvas.session.state']){let rejected=false;try{rejected=(await c.callTool({name,arguments:{sessionId:s.id,operationId:'kanvas.session.state',arguments:{sessionId:s.id}}})).isError===true;}catch{rejected=true;}expect(rejected,name).toBe(true);}
 expect(await h.runtime.store.get('session',s.id,true)).toEqual(before);expect(await h.runtime.store.get('display',d.id,true)).not.toHaveProperty('archivedAt');
 await service.archive.create(p,{sessionId:s.id,resource:'display',targetId:d.id});const r=await call(c,'kanvas_delete','kanvas.archive.delete',{sessionId:s.id,resource:'display',targetId:d.id});expect(r.isError).toBe(true);expect(await h.runtime.store.get('display',d.id,true)).toHaveProperty('archivedAt');
},120000);
it('permanent deletion enforces live credential scope and cannot cross-target another session',async()=>{
 const {h,owner,other,s,d,service,p}=await setup(),foreign=await other.session(),fd=await other.display(foreign.id),target={sessionId:s.id,resource:'display',targetId:d.id};await service.archive.create(p,target);
 for(const kind of ['read-only','foreign','selected-other','revoked','restricted']){let principal:any;if(kind==='restricted'){const key=await service.sessionAgentKeys.create(p,{sessionId:s.id,name:'restricted',lifetimeSeconds:3600,requestId:crypto.randomUUID()});principal=await service.auth.authorize({get:()=> 'Bearer '+key.secret} as any);}else{const issued=await service.auth.issueToken(kind==='foreign'?other.user!.id:p.userId,kind,kind==='read-only'?['read']:['read','publish'],kind==='selected-other'?[foreign.id]:undefined);principal=await service.auth.authorize({get:()=> 'Bearer '+issued.value} as any);if(kind==='revoked')await service.auth.revokeToken(p.userId,issued.token.id);}await expect(service.archive.delete(principal,target),kind).rejects.toBeDefined();expect(await h.runtime.store.get('display',d.id,true)).toHaveProperty('archivedAt');}
 await expect(service.archive.delete(p,{...target,targetId:fd.id})).rejects.toMatchObject({code:'NOT_FOUND'});expect(await h.runtime.store.get('display',fd.id,true)).toBeDefined();
});
