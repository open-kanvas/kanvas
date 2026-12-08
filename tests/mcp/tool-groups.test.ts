import {operationPolicy} from '../../src/server/mcp/operation-policy.js';
import {profileResultData} from '../../src/server/mcp/profile-guidance.js';
import {describe,it,expect} from 'vitest';
import {operationTable,publicReference,operationEntries,discoveryExample} from '../../src/server/mcp/operations.js';
import {listToolDefinitions,resolveToolCall} from '../../src/server/mcp/catalog.js';
import {discoveryCatalog,parseDiscoveryRequest,discoveryResult} from '../../src/server/mcp/discovery.js';
const tools=['kanvas_discover','kanvas_operate','kanvas_delete','kanvas_share'];
const context={principal:{userId:'catalog-test'},serviceAdmin:true};
describe('four-tool effect boundary',()=>{
 it('advertises exactly four titled tools with explicit truthful effect annotations',()=>{
  const listed=listToolDefinitions();expect(listed.map(t=>t.name)).toEqual(tools);
  for(const t of listed){expect(t.title).toBeTruthy();expect(t.name.length).toBeLessThanOrEqual(64);expect(Object.keys(t.annotations!).sort()).toEqual(['destructiveHint','idempotentHint','openWorldHint','readOnlyHint']);}
  expect(listed[0].annotations).toEqual({readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false});
  expect(listed[1].annotations).toMatchObject({readOnlyHint:false,destructiveHint:false});
  expect(listed[2].annotations?.destructiveHint).toBe(true);expect(listed[3].annotations).toMatchObject({readOnlyHint:false,destructiveHint:true,openWorldHint:true});
  for(const tool of listed.slice(1)){
   const ops=[...operationTable().values()].filter(o=>o.tool===tool.name);
   if(ops.some(o=>o.annotations.openWorldHint))expect(tool.annotations?.openWorldHint).toBe(true);
   if(tool.name!=='kanvas_operate'&&ops.some(o=>o.annotations.destructiveHint))expect(tool.annotations?.destructiveHint).toBe(true);
  }
 });
<<<<<<< HEAD
 it('keeps destructive effects independent of placement and covers every operation',()=>{
  const ops=[...operationTable().values()];expect(ops).toHaveLength(212);expect(operationTable().has('kanvas.session.end')).toBe(false);expect(operationTable().get('kanvas.history.read')).toMatchObject({tool:'kanvas_operate',annotations:{readOnlyHint:true,destructiveHint:false}});
  expect(ops.filter(o=>o.tool==='kanvas_operate')).toHaveLength(178);
=======
 it('applies the owner-selected Operate policy without changing Delete or Share',()=>{
  const ops=[...operationTable().values()];expect(ops).toHaveLength(211);expect(operationTable().has('kanvas.session.end')).toBe(false);expect(operationTable().get('kanvas.history.read')).toMatchObject({tool:'kanvas_operate',annotations:{readOnlyHint:true,destructiveHint:false}});
  expect(ops.filter(o=>o.tool==='kanvas_operate')).toHaveLength(177);
>>>>>>> d355b88ad25c2cd05f96c7ed8f4eba0749ecf554
  expect(ops.filter(o=>o.tool==='kanvas_delete')).toHaveLength(11);
  expect(ops.filter(o=>o.tool==='kanvas_share')).toHaveLength(23);
  for(const op of ops){
   if(op.tool!=='kanvas_operate'&&!op.annotations.readOnlyHint)expect(op.annotations.destructiveHint,op.id).toBe(true);
   else expect(op.annotations.destructiveHint,op.id).toBe(false);
  }
  for(const id of ['kanvas.archive.create','kanvas.archive.restore','kanvas.archive.delete','kanvas.member.remove','kanvas.share.revoke','kanvas.browser.auth.revoke'])
   expect(operationTable().get(id)?.annotations.destructiveHint,id).toBe(true);
  // Operate always returns false, including explicit declarations.
  expect(operationPolicy({name:'synthetic.explicit.write',destructive:true})).toMatchObject({tool:'kanvas_operate',destructive:false});
  expect(operationPolicy({name:'synthetic.explicit.effect',readOnly:true,destructive:true}).destructive).toBe(false);
  expect(operationPolicy({name:'synthetic.read',readOnly:true}).destructive).toBe(false);
  expect(operationPolicy({name:'synthetic.unproven.write',destructive:false}).destructive).toBe(false);
 });
 it('assigns every operation once and refuses every wrong dispatcher before argument validation',()=>{
  const ops=[...operationTable().values()];expect(ops.length).toBeGreaterThan(200);expect(new Set(ops.map(o=>o.id)).size).toBe(ops.length);
  expect(operationEntries()).toHaveLength(ops.length);
  for(const op of ops){
   expect(publicReference(op.id)?.tool).toBe(op.tool);
   const inventory=profileResultData('kanvas.account.inventory',{manage:{test:{read:[],change:[op.id]}}},'discovery') as any;expect(inventory.manage.test.change[0]).toContain(op.tool+' with operationId:');
   if(op.annotations.readOnlyHint)expect(op.tool).toBe('kanvas_operate');
   for(const wrong of tools.filter(t=>t!==op.tool)){
    const result=resolveToolCall('discovery',wrong,{operationId:op.id,arguments:{}});expect(result.error,op.id+' via '+wrong).toBeDefined();
    if(wrong!=='kanvas_discover')expect(JSON.stringify(result.error)).toContain(op.tool);
   }
   expect(discoveryExample({tool:'kanvas_operate',arguments:{operationId:op.id,arguments:{}}}).tool).toBe(op.tool);
  }
 });
 it('reports the same tool in complete list, search, get and examples',()=>{
  const list=discoveryCatalog.query('tool','list',{},context) as any;
  expect(list.complete).toBe(true);expect(list.results).toHaveLength(operationTable().size);
  for(const op of operationTable().values()){
   expect(list.results.find((x:any)=>x.id===op.id)?.tool).toBe(op.tool);
   const get=discoveryCatalog.query('tool','get',{id:op.id},context) as any;expect(get.entry.tool).toBe(op.tool);
   for(const e of get.entry.examples)expect(e.tool).toBe(op.tool);
  }
  const search=discoveryCatalog.query('tool','search',{query:'archive delete',limit:20},context) as any;
  for(const result of search.results)expect(result.tool).toBe(operationTable().get(result.id)!.tool);
 });
 it('preserves documentation fallback without nested execution or read-operation dispatch',()=>{
  expect(parseDiscoveryRequest('kanvas_operate',{operationId:'kanvas.discover',arguments:{catalog:'operations',action:'get',id:'kanvas.session.state'}})).toMatchObject({catalog:'operations',action:'get'});
  for(const wrong of ['kanvas_delete','kanvas_share'])expect(()=>parseDiscoveryRequest(wrong,{operationId:'kanvas.discover',arguments:{}})).toThrow();
  expect(()=>parseDiscoveryRequest('kanvas_operate',{operationId:'kanvas.discover',arguments:{operationId:'kanvas.session.state',arguments:{sessionId:'x'}}})).toThrow();
  expect(()=>parseDiscoveryRequest('kanvas_discover',{operationId:'kanvas.session.state',arguments:{}})).toThrow();
  const overview=JSON.stringify(discoveryResult('kanvas_discover',{},context));expect(overview).not.toContain('recentSessions":[');expect(overview).toContain('kanvas.devices.read');
 });
 it('keeps approved lifecycle and code-checked approvals routine, deletion and access separate',()=>{
  for(const id of ['kanvas.displays.clear','kanvas.login.decide','kanvas.screen.decide','kanvas.pairing.decide','kanvas.notifications.send','kanvas.link.open'])expect(operationTable().get(id)).toMatchObject({tool:'kanvas_operate',annotations:{destructiveHint:false}});
  for(const id of ['kanvas.archive.create','kanvas.archive.restore','kanvas.archive.delete','kanvas.asset.delete','kanvas.dataset.delete','kanvas.pin.remove','kanvas.monitor.stream.revoke'])expect(operationTable().get(id)?.tool).toBe('kanvas_delete');
  for(const id of ['kanvas.member.add','kanvas.member.remove','kanvas.share.create','kanvas.session.key.create','kanvas.board.post'])expect(operationTable().get(id)?.tool).toBe('kanvas_share');
  expect(resolveToolCall('discovery',['kanvas','call'].join('_'),{operationId:'kanvas.session.state',arguments:{}}).error).toBeDefined();
 });
});
