import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {afterEach,expect,it,vi} from 'vitest';
import {startHarness,type Harness,fact} from '../core/harness';
let h:Harness,client:Client;
afterEach(async()=>{vi.restoreAllMocks();await client?.close();await h?.close();});
it('prepares documented calls without live state reads; execution alone checks authority and revisions',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),s=await owner.session(),foreign=await other.session(),d=await owner.display(s.id);
 await owner.submit(s.id,[d.id],fact('Original'));
 const token=await h.runtime.auth.issueToken(owner.user!.id,'docs resolver',['read','publish']);client=new Client({name:'docs-resolver',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',h.baseUrl),{requestInit:{headers:{Authorization:'Bearer '+token.value}}}));
 const resolve=async(query:string,parameters:any={},context:any={sessionId:s.id,displayId:d.id})=>{const r=await client.callTool({name:'kanvas_discover',arguments:{catalog:'operations',action:'resolve',query,parameters,...context}});expect(r.isError).not.toBe(true);return (r.structuredContent as any).data;};
 const sessions=vi.spyOn(h.runtime.service,'sessions'),display=vi.spyOn(h.runtime.service,'display'),targets=vi.spyOn(h.runtime.service.publication,'resolveTarget');
 const before=(await h.runtime.store.list('update',s.id)).length;
 const missing=await resolve('inspect current screen',{},{});expect(missing.status).toBe('needs_input');expect(missing.possibleTargets).toBeUndefined();
 const inspect=await resolve('inspect current screen');expect(inspect.status).toBe('ready');expect(inspect.call.tool).toBe('kanvas_operate');
 const filter=await resolve('show only errors in this log');expect(filter.status).toBe('needs_input');expect(filter.arguments.selection).toBeUndefined();
 const target=await resolve('inspect current screen',{}, {targetRef:'not-looked-up'});expect(target.status).toBe('needs_input');
 const foreignRead=await resolve('inspect current screen',{}, {sessionId:foreign.id,displayId:d.id});expect(foreignRead.uncertainty.join()).toContain('not read or verified');
 expect(sessions).not.toHaveBeenCalled();expect(display).not.toHaveBeenCalled();expect(targets).not.toHaveBeenCalled();expect((await h.runtime.store.list('update',s.id)).length).toBe(before);
 expect((await client.callTool({name:inspect.call.tool,arguments:inspect.call.arguments})).isError).not.toBe(true);
 expect((await client.callTool({name:foreignRead.call.tool,arguments:foreignRead.call.arguments})).isError).toBe(true);
 const current=await h.runtime.service.display({userId:owner.user!.id},s.id,d.id);
 const edit=await resolve('edit current view',{expectedRevision:current.revision,requestId:'edit-docs',operations:[{op:'appendText',path:'/data/text',value:' addition'}]});expect(edit.status).toBe('ready');
 await owner.submit(s.id,[d.id],fact('New revision'));
 const stale=await client.callTool({name:edit.call.tool,arguments:edit.call.arguments});expect(stale.isError).toBe(true);expect(JSON.stringify(stale)).toContain('REVISION_CONFLICT');
 const fallback=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.discover',arguments:{catalog:'operations',action:'resolve',query:'inspect current screen',sessionId:s.id,displayId:d.id}}});expect(fallback.isError).not.toBe(true);
 const unsupported=await resolve('calculate average');expect(unsupported.status).toBe('unsupported');
 for(const sessionId of [null,42,'']){const invalid=await resolve('inspect current screen',{sessionId},{activeContext:{sessionId:s.id},displayId:d.id});expect(invalid.status).toBe('needs_input');expect(invalid.call).toBeUndefined();}
},30000);
