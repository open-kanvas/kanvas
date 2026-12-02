
import {describe,expect,it} from 'vitest';
import {checklistDataSchema,taskCustomColumns,projectTasks} from '../../src/shared/checklist';
// The former multi-column list is retired; these four cases cover its replacement's layout contract.
describe('unified checklist column and order contract',()=>{
 it('keeps forty written rows stable regardless of checked state',()=>{const items=Array.from({length:40},(_,i)=>({id:String(i),title:'Item '+i,checked:i%2===0}));expect(projectTasks(items).items).toEqual(items);});
 it('hides custom columns with no values without deleting their definitions',()=>{const data=checklistDataSchema.parse({columns:[{key:'owner',label:'Owner'},{key:'empty',label:'Empty'}],items:[{title:'A',fields:{owner:'Anna'}}]});expect(taskCustomColumns(data.columns,data.items).map(x=>x.key)).toEqual(['owner']);expect(data.columns).toHaveLength(2);});
 it('retains complete titles and details at supported limits',()=>{const data=checklistDataSchema.parse({items:[{title:'W'.repeat(300),summary:'s'.repeat(500),detail:'d'.repeat(8000)}]});expect(data.items[0].title).toHaveLength(300);expect(data.items[0].detail).toHaveLength(8000);expect(()=>checklistDataSchema.parse({items:[{title:'x'.repeat(301)}]})).toThrow();});
 it('accepts empty and 200 item lists, rejects 201, and defaults checkbox state to false',()=>{expect(checklistDataSchema.parse({items:[]}).items).toEqual([]);const items=Array.from({length:200},(_,i)=>({title:'Item '+i}));expect(checklistDataSchema.parse({items}).items.every(i=>i.checked===false)).toBe(true);expect(()=>checklistDataSchema.parse({items:[...items,{title:'extra'}]})).toThrow();});
});
