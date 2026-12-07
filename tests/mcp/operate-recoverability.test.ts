import {profileInstructions} from '../../src/server/mcp/profile-guidance.js';
import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {operationTable} from '../../src/server/mcp/operations.js';
import {discoveryToolDefinitions} from '../../src/server/mcp/discovery.js';
it('accounts for every Operate effect without claiming recoverable means additive',()=>{
 const audit=JSON.parse(readFileSync('docs/integration/operate-recoverability.json','utf8')) as {id:string;category:string;recovery:string}[];
 const operations=[...operationTable().values()].filter(x=>x.tool==='kanvas_operate');
 expect(audit.map(x=>x.id).sort()).toEqual(operations.map(x=>x.id).sort());
 for(const operation of operations){const row=audit.find(x=>x.id===operation.id)!;expect(row.recovery.length).toBeGreaterThan(15);expect(row.category==='read').toBe(operation.annotations.readOnlyHint);if(!operation.annotations.readOnlyHint)expect(operation.annotations.destructiveHint).toBe(true);}
 const tool=discoveryToolDefinitions().find(x=>x.name==='kanvas_operate')!;
 expect(tool.annotations?.destructiveHint).toBe(false);expect(tool.description!.length).toBeLessThan(350);
 expect(profileInstructions('discovery')).not.toContain('routine reversible work');
 expect(tool.description).not.toMatch(/nothing is deleted|changes are recoverable|prompt.free|always.allow/i);
});
