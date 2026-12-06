import express from 'express';
import {expect,it} from 'vitest';
import {mountMcp} from '../../src/server/mcp/index.js';
import {AppError} from '../../src/server/store.js';
import {DomainFixture} from './harness.js';
it('keeps upstream admission statuses distinct from malformed JSON without disclosing diagnostics',async()=>{
 const app=express(),service=new DomainFixture();let failure:unknown;
 app.use((_req,_res,next)=>failure?next(failure):next());
 const mounted=mountMcp(app,service),server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 const address=server.address();if(!address||typeof address==='string')throw Error('listener');
 const url='http://127.0.0.1:'+address.port+'/mcp';
 const post=(body='{}')=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body});
 try{
  for(const [code,status] of [['RATE_LIMIT',429],['CROSS_ORIGIN',403],['INVALID_HOST',403],['UNAUTHORIZED',401],['PRIVATE_CODE',400],['PRIVATE_CODE',503]] as const){
   failure=new AppError(code,'SECRET diagnostic payload',status);
   const response=await post();expect(response.status).toBe(status);
   const body=await response.json();expect(body).toMatchObject({jsonrpc:'2.0',id:null,error:{code:status>=500?-32603:-32600}});
   expect(JSON.stringify(body)).not.toMatch(/SECRET|PRIVATE_CODE|Malformed/);
   expect(response.headers.get('retry-after')).toBe(status===429?'60':null);
  }
  failure=new Error('SECRET unrelated middleware failure');
  const internal=await post();expect(internal.status).toBe(500);expect(await internal.json()).toMatchObject({error:{code:-32603,message:'KANVAS MCP could not complete this request.'}});
  failure=undefined;
  const malformed=await post('{');expect(malformed.status).toBe(400);expect(await malformed.json()).toMatchObject({error:{code:-32700,message:'Malformed MCP request body.'}});
  const unsupported=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','Content-Encoding':'not-supported'},body:'{}'});expect(unsupported.status).toBe(415);expect(await unsupported.json()).toMatchObject({error:{code:-32600}});
  const healthy=await post();expect(healthy.status).toBe(401);await healthy.text();
  expect(service.calls).toHaveLength(0);
 }finally{await mounted.close();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
