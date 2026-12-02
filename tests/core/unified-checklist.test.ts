import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {startHarness,type Harness,type Browser} from './harness.js';
import {validateView} from '../../src/shared/view-schemas.js';
import {checklistUpdateSchema} from '../../src/server/checklists.js';
import {viewPatchOperationSchema} from '../../src/shared/view-patch.js';
import {TEMPLATE_IDS} from '../../src/shared/types.js';

describe('unified checklist history and hard switch',()=>{
 let h:Harness,o:Browser,s:string,d:string,key:string,p:{userId:string};
 beforeEach(async()=>{h=await startHarness();o=await h.account();s=(await o.session()).id;d=(await o.display(s)).id;p={userId:o.user!.id};await o.submit(s,[d],{version:1,template:'checklist',title:'Original',data:{highlight:'b',showNumber:false,items:[{id:'a',title:'A',checked:true,detail:'A detail'},{id:'b',title:'B',checked:false,subtasks:[{id:'child',title:'Child',checked:true}]},{id:'c',title:'C',checked:false}]}});key=String((await h.runtime.service.display(p,s,d)).view!.data.checklistId);});
 afterEach(async()=>{await h?.close();});
 const update=(requestId:string,args:Record<string,unknown>={})=>h.runtime.service.checklists.update(p,{sessionId:s,checklistId:key,requestId,...args});
 const saved=()=>h.runtime.store.get<any>('unified-checklist',key);
 it('restores exact mixed checked states, order, fields, disclosure and number allocator; retries and CAS are preserved',async()=>{
  const original=structuredClone(await saved());await update('all',{check:['a','b','c'],title:'Changed',highlight:'c',sort:{by:'title',direction:'desc'}});
  const undo=await update('undo',{undo:true,expectedRevision:1});expect(undo.revision).toBe(2);const current=await saved();expect(current.data).toEqual(original.data);expect(current.title).toBe(original.title);expect(current.nextNumber).toBe(original.nextNumber);
  expect(await update('undo',{undo:true,expectedRevision:1})).toEqual(undo);
  await expect(update('stale',{undo:true,expectedRevision:1})).rejects.toMatchObject({code:'REVISION_CONFLICT'});
  await expect(update('undo',{check:['b']})).rejects.toMatchObject({code:'REQUEST_ID_CONFLICT'});
  await expect(update('mixed',{undo:true,check:['b']})).rejects.toBeTruthy();
  const old:any=await h.runtime.service.checklists.read(p,{sessionId:s,checklistId:key,revision:1,item:'b'});expect(old.item.checked).toBe(true);
  await update('restore',{restoreRevision:1});expect((await saved()).data.items.every((i:any)=>i.checked)).toBe(true);
 });
 it('restores the allocator even when visible data already matches the historical revision',async()=>{
  const original=structuredClone(await saved());await update('allocate',{add:[{id:'temporary',title:'Temporary'}]});await update('remove-temporary',{remove:['temporary']});
  expect((await saved()).data).toEqual(original.data);expect((await saved()).nextNumber).toBe(original.nextNumber+1);
  const restored=await update('restore-allocator',{restoreRevision:0});expect(restored.unchanged).not.toBe(true);expect((await saved()).nextNumber).toBe(original.nextNumber);
 });
 it('places additions and moves before or after stable ids or numbers; ambiguous and self targets roll back',async()=>{
  await update('add',{add:[{id:'d',title:'D',before:'b'},{id:'e',title:'E',after:3}]});expect((await saved()).data.items.map((i:any)=>i.id)).toEqual(['a','d','b','c','e']);
  await update('move',{items:[{item:'e',before:'a'},{item:'d',after:'c'}]});expect((await saved()).data.items.map((i:any)=>i.id)).toEqual(['e','a','b','c','d']);
  const before=await saved();for(const args of [{items:[{item:'a',before:'a'}]},{add:[{title:'X',index:0,after:'b'}]},{items:[{item:'a',before:'missing'}]}])await expect(update(JSON.stringify(args).length+'bad',args)).rejects.toBeTruthy();expect(await saved()).toEqual(before);
 });
 it('keeps twenty revisions while preserving held snapshots beyond the undo retention window',async()=>{
  await h.runtime.service.updateDisplay(p,s,d,{held:true});const display=structuredClone(await h.runtime.service.store.get('display',d));
  for(let i=0;i<23;i++)await update('change-'+i,{items:[{item:'a',detail:'Detail '+i}]});
  const read:any=await h.runtime.service.checklists.read(p,{sessionId:s,checklistId:key});expect(read.retainedRevisions).toHaveLength(20);expect(read.retainedRevisions).toEqual(Array.from({length:20},(_,i)=>i+3));
  await expect(h.runtime.service.checklists.read(p,{sessionId:s,checklistId:key,revision:0})).rejects.toMatchObject({code:'NOT_FOUND'});
  expect(await h.runtime.service.store.get('display',d)).toEqual(display);expect((await h.runtime.service.checklists.displayItem(p,s,d,'a')).detail).toBe('A detail');
  await h.runtime.service.updateDisplay(p,s,d,{held:false});const released=await h.runtime.service.store.get('display',d);await update('change-22',{items:[{item:'a',detail:'Detail 22'}]});expect(await h.runtime.service.store.get('display',d)).toEqual(released);
  await h.runtime.service.checklists.show(p,{sessionId:s,displayId:d,checklistId:key,requestId:'catchup'});expect((await h.runtime.service.checklists.displayItem(p,s,d,'a')).detail).toBe('Detail 22');
 });
 it('rejects old operations, template, fields, replacement and general checklist patch without touching historical data',async()=>{
  expect(TEMPLATE_IDS.filter(x=>x==='checklist')).toHaveLength(1);expect(TEMPLATE_IDS).not.toContain('task-list');
  expect(()=>validateView({version:1,template:'task-list',data:{items:[]}})).toThrow();expect(()=>validateView({version:1,template:'checklist',data:{items:[{id:'a',text:'Old'}]}})).toThrow();
  for(const extra of [{mode:'replace'},{allowRemove:true},{taskListId:key}])expect(checklistUpdateSchema.safeParse({sessionId:s,checklistId:key,requestId:'x',...extra}).success).toBe(false);
  expect(viewPatchOperationSchema.safeParse({op:'checklist',action:'remove',itemId:'a'}).success).toBe(false);
  await expect(h.runtime.service.execute('kanvas.tasklist.read',{sessionId:s},p)).rejects.toBeTruthy();
  const nested=await o.display(s);await o.submit(s,[nested.id],{version:1,template:'presentation',data:{slides:[{version:1,template:'checklist',data:{items:[{id:'nested',title:'Nested'}]}}]}});
  await expect(h.runtime.service.execute('kanvas.view.patch',{sessionId:s,displayId:nested.id,requestId:'nested-patch',operations:[{op:'set',path:'/data/slides/0/data/items/0/checked',value:true}]},p)).rejects.toBeTruthy();
  const legacy={id:'historical',sessionId:s,revision:7,view:{version:1,template:'checklist',data:{items:[{id:'old',text:'Do not destroy'}]}}};await h.runtime.store.put('checklist',legacy);await update('new-only',{check:['b']});expect(await h.runtime.store.get('checklist','historical')).toEqual(legacy);
 });
 it('keeps omitted frame flags inherited and explicit flags intact through narrow changes and recall',async()=>{
  await h.runtime.service.updateConfig(p,s,undefined,{showTitle:false,showCaption:true,showControls:true});
  await update('inherit',{check:['a']});let display=await h.runtime.service.display(p,s,d);for(const key of ['showTitle','showCaption','showControls'])expect(Object.hasOwn(display.view!,key)).toBe(false);
  const raw:any=await h.runtime.store.get('display',d);raw.view={...raw.view,showTitle:true,showCaption:false,showControls:false};await h.runtime.store.put('display',raw);
  await update('explicit',{check:['b']});display=await h.runtime.service.display(p,s,d);expect(display.view).toMatchObject({showTitle:true,showCaption:false,showControls:false});
 });
});
