import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {describe,it,expect} from 'vitest';
import {DISCOVERY_TOOL_NAMES} from '../../src/server/mcp/operations.js';
const roots=['README.md','CONTRIBUTING.md','docs','tests/fixtures/owner-readme.md'];
function files(path:string):string[]{return path.endsWith('.md')?[path]:readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(path,e.name)):e.name.endsWith('.md')?[join(path,e.name)]:[]);}
// Only assertions of a COMPLETE callable list, not normal two-tool workflows.
export function incompleteToolLists(text:string){return text.split('\n').filter(line=>/(?:only callable tools|advertised MCP tools|clients use|(?:Two|Three|Four|[234]) MCP tools)/i.test(line)&&DISCOVERY_TOOL_NAMES.some(name=>!line.includes(name)));}
describe('four-tool documentation contract',()=>{
 it('keeps explicit complete lists and the owner README fixture current',()=>{
  for(const path of roots.flatMap(files)){const text=readFileSync(path,'utf8');expect(incompleteToolLists(text),path).toEqual([]);expect(text.includes('kanvas_'+'call'),path).toBe(false);}
 });
 it('detects stale complete-list wording without forbidding ordinary workflows',()=>{
  expect(incompleteToolLists('The only callable tools are kanvas_discover and kanvas_operate.')).toHaveLength(1);
  expect(incompleteToolLists('Two MCP tools, kanvas_discover and kanvas_operate')).toHaveLength(1);
  expect(incompleteToolLists('First use kanvas_discover, then kanvas_operate.')).toEqual([]);
 });
 it('allows the retired tool spelling only in its explicit wire rejection test',()=>{
  const scan=(path:string):string[]=>readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?scan(join(path,e.name)):/\.(?:ts|tsx|md)$/.test(e.name)?[join(path,e.name)]:[]);
  const retired='kanvas_'+'call';
  for(const path of [...scan('src'),...scan('tests')])if(readFileSync(path,'utf8').includes(retired)){expect(path).toBe('tests/mcp/exhaustive-wire-routing.test.ts');expect(readFileSync(path,'utf8')).toContain('expect(rejected,name).toBe(true)');}
 });
 it('keeps invite/revocation routing explicit',()=>{expect(readFileSync('docs/browser-auth-invites.md','utf8')).toContain('tool named in each operation’s discovery entry');});
});
