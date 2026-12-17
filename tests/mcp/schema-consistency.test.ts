import {describe,it,expect} from 'vitest';
import {z} from 'zod';
import {CANONICAL_TOOLS,canonicalToolDefinitions,parseCanonicalArguments} from '../../src/server/mcp/canonical';
import {resolveToolCall} from '../../src/server/mcp/catalog';
import {discoveryCatalog,discoveryResult} from '../../src/server/mcp/discovery';
import {overview} from '../../src/server/mcp/overview';
import {navigationActionSchema} from '../../src/shared/navigation';
import {viewPatchSchema} from '../../src/shared/view-patch';
import {checklistUpdateSchema} from '../../src/server/checklists';
const base={sessionId:'session',displayId:'display',requestId:'request'};
const resolve=(operationId:string,args:unknown)=>resolveToolCall('discovery','kanvas_operate',{operationId,arguments:args});
describe('schema consistency and first-call discovery',()=>{
 it('normalizes singular/plural targets without dropping targets or accepting conflicts',()=>{
  expect(resolve('kanvas.display.history',{sessionId:'session',displayIds:['display']})).toMatchObject({args:{sessionId:'session',displayId:'display'}});
  const args={sessionId:'session',displayId:'display',view:{version:1,template:'fact',data:{text:'source'}}};
  expect(resolve('kanvas.publish',args)).toMatchObject({args:{displayIds:['display']}});
  expect(resolve('kanvas.publish',{...args,displayIds:['other']})).toHaveProperty('error');
  expect(resolve('kanvas.publish',{...args,displayIds:['display']})).not.toHaveProperty('error');
  for(const displayIds of [[],['display','other'],['display','display'],[null]])expect(resolve('kanvas.display.history',{sessionId:'session',displayIds})).toHaveProperty('error');
 });
 it('advertises aliases and keeps all original target schemas constrained',()=>{
  for(const t of CANONICAL_TOOLS){const json=z.toJSONSchema(t.schema,{io:'input',unrepresentable:'any'}) as any;
   if(json.properties?.displayId&&json.properties?.displayIds){expect(t.schema.safeParse({displayIds:['a','b'],displayId:'a'}).success).toBe(false);}
  }
  const history=canonicalToolDefinitions().find(x=>x.name==='kanvas.display.history')!;
  expect(history.inputSchema.anyOf).toEqual([{required:['displayId']},{required:['displayIds']}]);
  const update=canonicalToolDefinitions().find(x=>x.name==='kanvas.display.update')!;
  expect(update.inputSchema.allOf).toEqual([{anyOf:expect.arrayContaining([{required:['width']}])}]);
  expect(history.inputSchema.properties).toHaveProperty('displayIds');
 });
 it('normalizes zoom/scroll aliases and rejects conflicting action fields',()=>{
  expect(navigationActionSchema.parse({action:'zoom',zoom:1.5})).toEqual({action:'zoom',scale:1.5});
  for(const [direction,expected] of [['up',{deltaY:-.8}],['down',{deltaY:.8}],['top',{y:0}],['bottom',{y:1}]] as const)expect(navigationActionSchema.parse({action:'scroll',direction})).toEqual({action:'scroll',...expected});
  for(const a of [{action:'zoom',zoom:1,scale:2},{action:'zoom',zoom:1,direction:'in'},{action:'scroll',direction:'down',y:1},{action:'scroll',direction:'next'}])expect(navigationActionSchema.safeParse(a).success).toBe(false);
  const invalid=resolve('kanvas.navigation.control',{...base,navigation:{action:'scroll',zoom:2}});
  expect(JSON.stringify(invalid)).toContain('allowedFields');
 });
 it('accepts replace/add only as set and preserves protected path semantics',()=>{
  for(const op of ['replace','add'])expect(viewPatchSchema.parse({...base,operations:[{op,path:'/data/text',value:'exact source'}]}).operations[0].op).toBe('set');
  expect(viewPatchSchema.safeParse({...base,operations:[{op:'move',path:'/data/text',value:'x'}]}).success).toBe(false);
 });
 it('accepts checklist id/note aliases, preserves highlight location and rejects conflicts',()=>{
  const args={sessionId:'session',checklistId:'list',requestId:'request',items:[{id:'t7',note:'exact source'}],highlight:'t7'};
  expect(checklistUpdateSchema.parse(args).items).toEqual([{item:'t7',detail:'exact source'}]);
  for(const item of [{id:'t7',item:'t8'},{id:'t7',note:'a',detail:'b'},{id:'t7',highlight:true}])expect(checklistUpdateSchema.safeParse({...args,items:[item]}).success).toBe(false);
 });
 it('exposes required inputs, fields and every navigation action before execution',()=>{
  const context={principal:{userId:'owner'}};
  const result=discoveryCatalog.query('tool','search',{query:'kanvas.navigation.control',limit:1},context) as any;
  expect(result.results[0]).toMatchObject({id:'kanvas.navigation.control',requiredInputs:expect.arrayContaining(['sessionId','navigation']),fields:expect.arrayContaining(['displayId','displayIds'])});
  expect(new Set(result.results[0].examples.map((x:any)=>x.arguments.arguments.navigation.action)).size).toBe(navigationActionSchema.options.length);
  for(const e of result.results[0].examples)expect(resolve(e.arguments.operationId,e.arguments.arguments)).not.toHaveProperty('error');
  expect(result.note).toContain('kanvas_share');
  const listed=discoveryCatalog.query('tool','list',{prefix:'kanvas.window.overview'},context) as any;
  expect(listed.results[0]).toMatchObject({requiredInputs:['windowId'],fields:expect.arrayContaining(['deviceId','windowId'])});
  const summary=overview(context,{screens:[],recentSessions:[],savedGuidance:null}).operations.find(x=>x.id==='kanvas.window.overview');
  expect(summary).toMatchObject({requiredInputs:['windowId']});
  const plain=discoveryResult('kanvas_discover',{catalog:'operations',action:'list',prefix:'kanvas.window.overview'},context);
  expect(JSON.stringify(plain.content)).toContain('requiredInputs:');
  expect(JSON.stringify(plain.content)).toContain('fields:');
  expect(JSON.stringify(plain.content)).toContain('windowId');
  const overviewArgs=parseCanonicalArguments('kanvas.window.overview',{windowId:'owned-window'});expect(overviewArgs).toMatchObject({windowId:'owned-window'});
 });
});
