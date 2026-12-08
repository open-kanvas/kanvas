import {afterEach,it,expect} from 'vitest';
import {harness} from './harness.js';
import {operationTable} from '../../src/server/mcp/operations.js';
const servers:Awaited<ReturnType<typeof harness>>[]=[];
afterEach(async()=>{for(const h of servers.splice(0))await h.close();});
it.each(['modern','legacy'] as const)('%s exposes matching Operate annotations in tools/list, every get and overview',async era=>{
 const h=await harness();servers.push(h);Object.assign(h.service,{discoveryIsAdmin:async()=>true});const {client}=await h[era](h.service.issue('owner'));
 const tools=(await client.listTools()).tools;
 expect(tools.map(t=>[t.name,t.annotations])).toEqual([
 ['kanvas_discover',{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}],
 ['kanvas_operate',{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true}],
 ['kanvas_delete',{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:false}],
 ['kanvas_share',{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true}],
 ]);
 const overview=await client.callTool({name:'kanvas_discover',arguments:{}});
 expect(overview.isError).not.toBe(true);
 const data=(overview.structuredContent as any).data;
 expect(data.operations).toHaveLength(operationTable().size);
 for(const op of operationTable().values()){
  const result=await client.callTool({name:'kanvas_discover',arguments:{catalog:'operations',action:'get',id:op.id}});
  expect(result.isError,op.id).not.toBe(true);
  const entry=(result.structuredContent as any).data.entry;
  expect(entry.tool).toBe(op.tool);expect(entry.annotations).toEqual(op.annotations);
  const summary=data.operations.find((x:any)=>x.id===op.id);
  expect(summary.tool).toBe(op.tool);expect(summary.annotations).toEqual(entry.annotations);
  if(op.id==='kanvas.publish')expect(entry.annotations.openWorldHint).toBe(false);
  expect(entry.annotations.destructiveHint,op.id).toBe(op.tool!=='kanvas_operate');
 }
 expect(h.service.calls).toEqual([]);
},30000);
