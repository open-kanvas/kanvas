import {afterEach,expect,it} from 'vitest';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {Client as LegacyClient} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport as LegacyTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {startHarness,type Harness} from '../core/harness.js';
import {publicGuidanceText} from '../../src/server/mcp/operations.js';
import {viewerLinkGuidanceFor} from '../../src/server/mcp/viewer-link-guidance.js';
let h:Harness|undefined,c:Client|LegacyClient|undefined;
afterEach(async()=>{await c?.close();c=undefined;await h?.close();h=undefined;});
it.each(['modern','legacy'])('%s returns default first-contact viewer guidance without a responseContext stub',async era=>{
 h=await startHarness();const owner=await h.account(),token=await h.runtime.auth.issueToken(owner.user!.id,'Default handoff',['read','publish']);
 const headers={Authorization:'Bearer '+token.value,'Kanvas-Connection-Id':'default-handoff-'+era};
 if(era==='modern'){const client=new Client({name:'default-handoff',version:'1'},{versionNegotiation:{mode:{pin:'2026-07-28'}}});c=client;await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',h.baseUrl),{requestInit:{headers}}));}
 else {const client=new LegacyClient({name:'default-handoff',version:'1'});c=client;await client.connect(new LegacyTransport(new URL('/mcp',h.baseUrl),{requestInit:{headers}}));}
 const call=async(operationId:string,args:Record<string,unknown>)=>{const result=await c!.callTool({name:'kanvas_operate',arguments:{operationId,arguments:args}});expect(result.isError,JSON.stringify(result)).not.toBe(true);return result.structuredContent as any;};
 // No list/discover prelude or fullOrientation override. Real service determines
 // first-contact state and whether a receiver is connected.
 const created=await call('kanvas.session.create',{name:'Default first handoff',initialDisplay:false});
 expect(created.orientation.viewerLink).toBe(publicGuidanceText(viewerLinkGuidanceFor('kanvas.session.create')!,'discovery'));
 expect(created.data.id).toEqual(expect.any(String));
 const sessionId=created.data.id;
 const registered=await call('kanvas.display.register',{sessionId,name:'No browser connected',width:443,height:823});
 expect(registered.orientation.viewerLink).toBe(publicGuidanceText(viewerLinkGuidanceFor('kanvas.display.register')!,'discovery'));
 expect(registered.data.viewerUrl).toEqual(expect.any(String));
 expect(registered.data.viewerUrl).toContain(registered.data.id);
 const published=await call('kanvas.publish',{sessionId,displayIds:[registered.data.id],requestId:'default-handoff',view:{version:1,template:'fact',data:{text:'Synthetic handoff'}}});
 expect(published.orientation.viewerLink).toBe(publicGuidanceText(viewerLinkGuidanceFor('kanvas.publish')!,'discovery'));
 expect(published.data.status).not.toBe('applied');
 expect(published.data).not.toHaveProperty('browserPainted');
 const addressed=await call('kanvas.address.get',{sessionId,displayId:registered.data.id});
 expect(addressed.orientation.viewerLink).toBe(publicGuidanceText(viewerLinkGuidanceFor('kanvas.address.get')!,'discovery'));
 expect(addressed.data.url).toEqual(expect.any(String));
 expect(addressed.data.viewerUrl).toBe(registered.data.viewerUrl);
},30000);
