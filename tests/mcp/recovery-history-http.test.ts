import {afterEach,it,expect} from 'vitest';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {Client as LegacyClient} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport as LegacyTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {startHarness,type Harness} from '../core/harness.js';
let h:Harness;const clients:any[]=[];
afterEach(async()=>{for(const c of clients.splice(0))await c.close();await h?.close();});
it.each(['modern','legacy'])('%s exposes paged history only through Operate with current authorization',async era=>{
 h=await startHarness();const owner=await h.account(),other=await h.account(),s=await owner.session(),p={userId:owner.user!.id};
 await h.runtime.service.execute('kanvas.guidance.set',{scope:'session',sessionId:s.id,text:'PRIVATE-RECOVERY-CANARY',requestId:'first'},p);
 await h.runtime.service.execute('kanvas.guidance.set',{scope:'session',sessionId:s.id,text:'current',requestId:'second'},p);
 const connect=async(user:string)=>{const issued=await h.runtime.auth.issueToken(user,'history reader',['read']);const options={requestInit:{headers:{Authorization:'Bearer '+issued.value}}};let c:any;
  if(era==='modern'){c=new Client({name:'history-test',version:'1'},{versionNegotiation:{mode:{pin:'2026-07-28'}}});await c.connect(new StreamableHTTPClientTransport(new URL('/mcp',h.baseUrl),options));}
  else {c=new LegacyClient({name:'history-test',version:'1'});await c.connect(new LegacyTransport(new URL('/mcp',h.baseUrl),options));}clients.push(c);return {c,issued};};
 const {c,issued}=await connect(p.userId),foreign=await connect(other.user!.id);
 const call=(client:any,name='kanvas_operate')=>client.callTool({name,arguments:{operationId:'kanvas.history.read',arguments:{kind:'agent-guidance',scope:'session',targetId:s.id,limit:1}}});
 const good=await call(c);expect(good.isError).not.toBe(true);expect(JSON.stringify(good)).toContain('PRIVATE-RECOVERY-CANARY');expect(JSON.stringify(good)).toContain('nextCursor');
 for(const tool of ['kanvas_delete','kanvas_share'])expect((await call(c,tool)).isError).toBe(true);
 const denied=await call(foreign.c);expect(denied.isError).toBe(true);expect(JSON.stringify(denied)).not.toContain('PRIVATE-RECOVERY-CANARY');
 await h.runtime.auth.revokeToken(p.userId,issued.token.id);
 let rejected=false;try{const result=await call(c);rejected=result.isError===true;expect(JSON.stringify(result)).not.toContain('PRIVATE-RECOVERY-CANARY');}catch{rejected=true;}expect(rejected).toBe(true);
},30000);
