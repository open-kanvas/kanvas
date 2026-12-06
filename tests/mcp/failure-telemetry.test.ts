import express from 'express';
import {randomUUID} from 'node:crypto';
import {expect,it} from 'vitest';
import {z} from 'zod';
import {AppError} from '../../src/server/store.js';
import {InputError} from '../../src/server/input-errors.js';
import {RenderingError} from '../../src/server/rendering/errors.js';
import {safeError,toolFailure} from '../../src/server/mcp/results.js';
import type {McpService} from '../../src/server/mcp/types.js';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {mountMcp} from '../../src/server/mcp/index.js';
import {eventContext,requestFailureProperties,telemetryRecordingHealth} from '../../src/server/raw-events.js';
import {DomainFixture} from './harness.js';
async function setup(options:Parameters<typeof mountMcp>[2]={}){
 const app=express(),service=new DomainFixture(),records:Record<string,unknown>[]=[];
 app.use((_req,res,next)=>eventContext.run({correlationId:randomUUID()},()=>{const context=eventContext.getStore();res.once('finish',()=>records.push({status:res.statusCode,...requestFailureProperties(res.statusCode,context)}));next();}));
 const mounted=mountMcp(app,service,options),server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const address=server.address();if(!address||typeof address==='string')throw Error('listener');
 const url=new URL('http://127.0.0.1:'+address.port+'/mcp'),token=service.issue('owner');
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'};
 const init=()=>fetch(url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'telemetry',version:'1'}}})});
 return {service,records,url,headers,init,close:async()=>{await mounted.close();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}};
}
it.each([{maxLegacySessions:1,code:'MCP_GLOBAL_CONNECTION_LIMIT',layer:'mcp-global'},{maxSessionsPerPrincipal:1,code:'MCP_PRINCIPAL_CONNECTION_LIMIT',layer:'mcp-principal'}])('records direct connection cap $code without changing transport response',async({code,layer,...options})=>{
 const h=await setup(options);try{
 const first=await h.init();expect(first.status).toBe(200);await first.text();
 const capped=await h.init();expect(capped.status).toBe(429);expect(await capped.text()).toContain('MCP connection limit reached.');
 expect(h.records.at(-1)).toMatchObject({status:429,errorCode:code,reasonKind:'known',limitLayer:layer});
 const missing=await fetch(h.url,{headers:{...h.headers,'mcp-session-id':randomUUID(),'mcp-protocol-version':'2025-06-18'}});expect(missing.status).toBe(404);await missing.text();expect(h.records.at(-1)?.errorCode).toBe('MCP_SESSION_UNAVAILABLE');
 }finally{await h.close();}
});
it('records discovery malformed arguments, successful absence, opaque invocation and metadata failure',async()=>{
 const h=await setup(),calls:any[]=[];h.service.recordToolCall=async(_p,e)=>{calls.push(e);};
 const client=new Client({name:'telemetry',version:'1'});
 try{await client.connect(new StreamableHTTPClientTransport(h.url,{requestInit:{headers:h.headers}}));
 expect((await client.callTool({name:'kanvas_discover',arguments:{catalog:'SECRET_TOKEN_ABC'}})).isError).toBe(true);
 expect(calls.at(-1)).toMatchObject({status:'failed',errorCode:'INVALID_ARGUMENT'});
 expect(calls.at(-1).id).toMatch(/^[a-f0-9-]{36}$/);expect(JSON.stringify(calls)).not.toContain('SECRET_TOKEN_ABC');
 expect((await client.callTool({name:'kanvas_discover',arguments:{}})).isError).not.toBe(true);expect(calls.at(-1).errorCode).toBeUndefined();
 const before=telemetryRecordingHealth().tool;h.service.recordToolCall=async()=>{throw Error('SECRET_TOKEN_ABC');};
 expect((await client.callTool({name:'kanvas_discover',arguments:{}})).isError).not.toBe(true);expect(telemetryRecordingHealth().tool).toBe(before+1);
 }finally{await client.close();await h.close();}
});

it('retains unknown authorization exceptions without falsely claiming invalid token',async()=>{
 const h=await setup();h.service.authorize=async()=>{throw Error('SECRET_TOKEN_ABC');};
 try{const response=await fetch(h.url,{headers:h.headers});expect(response.status).toBe(401);await response.text();expect(h.records.at(-1)).toMatchObject({errorCode:'AUTHORIZATION_ERROR',reasonKind:'known'});expect(JSON.stringify(h.records)).not.toContain('SECRET_TOKEN_ABC');}finally{await h.close();}
});
it('records the independent modern subscription cap',async()=>{
 const h=await setup({maxSessionsPerPrincipal:1}),client=new Client({name:'telemetry',version:'1'},{versionNegotiation:{mode:{pin:'2026-07-28'}}});
 try{await client.connect(new StreamableHTTPClientTransport(h.url,{requestInit:{headers:h.headers}}));const subscription=await client.listen({resourceSubscriptions:['kanvas://sessions/alpha/config']});
 await expect(client.listen({resourceSubscriptions:['kanvas://sessions/alpha/config']})).rejects.toMatchObject({status:429});
 expect(h.records.some(r=>r.errorCode==='MCP_SUBSCRIPTION_LIMIT'&&r.limitLayer==='mcp-subscription')).toBe(true);await subscription.close();
 }finally{await client.close();await h.close();}
});

const toolErrors = [
 {label:'exact application rate limit',error:new AppError('RATE_LIMITED','SECRET_TOKEN_ABC',429),code:'RATE_LIMITED',responseCode:'LIMIT_EXCEEDED'},
 {label:'exact rendering reason',error:new RenderingError('INVALID_CHART_SOURCE','SECRET_TOKEN_ABC'),code:'INVALID_CHART_SOURCE'},
 {label:'unknown application code with rate status',error:new AppError('SECRET_TOKEN_ABC','SECRET_TOKEN_ABC',429),code:'UNKNOWN_REASON',responseCode:'LIMIT_EXCEEDED'},
 {label:'unknown application code with validation status',error:new AppError('SECRET_TOKEN_ABC','private',400),code:'UNKNOWN_REASON',responseCode:'INVALID_ARGUMENT'},
 {label:'case-altered application code',error:new AppError('rate_limited','private',429),code:'UNKNOWN_REASON'},
 {label:'untrusted known code and forbidden status',error:{code:'RATE_LIMITED',status:403,message:'SECRET_TOKEN_ABC'},code:'UNKNOWN_REASON'},
 {label:'untrusted unknown code',error:{code:'SECRET_TOKEN_ABC',statusCode:401},code:'UNKNOWN_REASON',responseCode:'UNAUTHORIZED'},
 {label:'input validation',error:new InputError([{path:'arguments',problem:'required'}]),code:'INVALID_ARGUMENT'},
 {label:'schema validation',error:z.string().safeParse(42).error!,code:'INVALID_ARGUMENT'},
 {label:'unexpected exception',error:Error('SECRET_TOKEN_ABC'),code:'UNKNOWN_REASON',responseCode:'INTERNAL_ERROR'},
 {label:'undefined rejection',error:undefined,code:'UNKNOWN_REASON',responseCode:'INTERNAL_ERROR'},
];
for (const route of ['regular','discovery'] as const) {
 it.each(toolErrors)(route+' tool records $label without response-based cause inference',async({error,code,responseCode})=>{
  const h=await setup(),calls:any[]=[];
  h.service.recordToolCall=async(_p,e)=>{calls.push(e);};
  if(route==='regular')h.service.execute=async()=>{throw error;};
  else (h.service as McpService).customTemplateCatalog=async()=>{throw error;};
  const client=new Client({name:'telemetry',version:'1'});
  try{
   await client.connect(new StreamableHTTPClientTransport(h.url,{requestInit:{headers:h.headers}}));
   const response=await client.callTool(route==='regular'
    ? {name:'kanvas_operate',arguments:{operationId:'kanvas.sessions.list',arguments:{}}}
    : {name:'kanvas_discover',arguments:{catalog:'templates',action:'list'}});
   expect(response.isError).toBe(true);
   const expectedResponse=safeError(error);
   if(responseCode)expect(expectedResponse.code).toBe(responseCode);
   const normalized=toolFailure(error,undefined,'discovery',route==='regular'?'kanvas.sessions.list':undefined);
   expect(response.structuredContent).toMatchObject(normalized.structuredContent!);
   expect(calls).toHaveLength(1);
   expect(calls[0]).toMatchObject({status:'failed',errorCode:code});
   expect(JSON.stringify(calls)).not.toContain('SECRET_TOKEN_ABC');
  }finally{await client.close();await h.close();}
 });
}
