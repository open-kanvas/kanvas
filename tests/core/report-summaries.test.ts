import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {Client as LegacyClient} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport as LegacyTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {tableCellUrl} from '../../src/client/renderers/Table';
import {afterEach,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,type Harness,success} from './harness';
import type {ReportRecord} from '../../src/shared/reports';
import {reportsReadSchema,reportsUpdateSchema} from '../../src/shared/reports';
import {resolveToolCall} from '../../src/server/mcp/catalog';
import {safeError} from '../../src/server/mcp/results';
let h:Harness;afterEach(async()=>{await h?.close();});
const base={allAccounts:false,kind:'all' as const,status:'all' as const,limit:200,fields:'summary' as const};
async function fixture(){h=await startHarness();const owner=await h.account(),other=await h.account();return {owner,other,svc:h.runtime.service,p:{userId:owner.user!.id},q:{userId:other.user!.id}};}
async function seed(authorId:string,n:number,sessionId?:string){const records:ReportRecord[]=[];await h.runtime.store.atomic(async()=>{for(let i=0;i<n;i++){const r:ReportRecord={id:randomUUID(),accountId:authorId,authorId,...(sessionId?{sessionId}:{}),kind:i%2?'error':'feedback',status:'open',revision:0,title:'Gallery '+i,description:'PRIVATE-DESCRIPTION '+ 'x'.repeat(11000),createdAt:new Date(Date.UTC(2026,11,1)+i*60000).toISOString(),updatedAt:'2026-12-07T00:00:00.000Z',history:[],context:{},redacted:false};await h.runtime.store.put('report',r);records.push(r);}});return records;}
it('pages 205 long reports in bounded summaries with exact authorized counts and no prose',async()=>{
 const {owner,other,svc,p,q}=await fixture(),records=await seed(p.userId,205);await seed(q.userId,2);
 const first=await svc.reports.read(p,base);expect(first.reports).toHaveLength(200);expect(first).toMatchObject({totalCount:205,hasMore:true});
 expect(Object.keys(first.reports[0]).sort()).toEqual(['createdAt','id','kind','revision','status','title','updatedAt']);expect(JSON.stringify(first)).not.toContain('PRIVATE-DESCRIPTION');expect(Buffer.byteLength(JSON.stringify(first))).toBeLessThan(64*1024);
 const second=await svc.reports.read(p,{...base,afterId:first.nextCursor});expect(second).toMatchObject({totalCount:205,hasMore:false});expect(second.reports).toHaveLength(5);expect(second.nextCursor).toBeUndefined();expect(new Set([...first.reports,...second.reports].map(r=>r.id)).size).toBe(205);
 await expect(svc.reports.read(q,{...base,afterId:first.nextCursor})).rejects.toMatchObject({code:'INVALID_CURSOR'});
 expect((await svc.reports.read(q,base)).totalCount).toBe(2);
 await expect(svc.reports.read(q,{...base,allAccounts:true})).rejects.toMatchObject({code:'FORBIDDEN'});
 const full=await svc.reports.read(p,{...base,fields:'full',limit:20,reportId:records[0].id});expect(full.reports[0]).toMatchObject({description:records[0].description});
 const byteBound=await svc.reports.read(p,{...base,fields:'full',limit:20});expect(byteBound.reports.length).toBeLessThan(20);expect(byteBound.hasMore).toBe(true);expect(byteBound.nextCursor).toBe(byteBound.reports.at(-1)!.id);
 const http=success(await owner.request<any>('GET','/api/reports?fields=summary&limit=200'));expect(http.reports).toHaveLength(200);expect(http.totalCount).toBe(205);
});
it('filters dates as exclusive instants, literal title text, kind/status/session and authorized admin scope',async()=>{
 const {owner,svc,p,q}=await fixture(),s=await owner.session(),r=await seed(p.userId,5,s.id);await seed(q.userId,1);
 expect((await svc.reports.read(p,{...base,sessionId:s.id,kind:'error',createdAfter:r[0].createdAt,createdBefore:r[4].createdAt,title:'GALLERY'})).reports.map(x=>x.id)).toEqual([r[3].id,r[1].id]);
 expect((await svc.reports.read(p,{...base,title:'%'})).totalCount).toBe(0);
 expect((await svc.reports.read(p,{...base,status:'resolved'})).totalCount).toBe(0);
 expect((await svc.reports.read(p,{...base,createdAfter:'2026-12-01T01:00:00+01:00',createdBefore:r[2].createdAt})).reports.map(x=>x.id)).toEqual([r[1].id]);
 const sessionHttp=success(await owner.request<any>('GET','/api/sessions/'+s.id+'/reports?fields=summary&limit=200&title=gallery'));expect(sessionHttp.totalCount).toBe(5);expect(sessionHttp.reports[0].description).toBeUndefined();
 svc.accounts.serviceAdmins.add(p.userId);expect((await svc.reports.read(p,{...base,allAccounts:true})).totalCount).toBe(6);expect((await svc.reports.read(p,{...base,allAccounts:true,sessionId:s.id})).totalCount).toBe(5);
 const token=await h.runtime.auth.issueToken(p.userId,'selected',['read','publish'],[s.id]);await expect(svc.reports.read({...p,tokenId:token.token.id},base)).rejects.toMatchObject({code:'FORBIDDEN'});
 expect((await svc.reports.read({...p,tokenId:token.token.id},{...base,sessionId:s.id})).totalCount).toBe(5);
});
it('slim review receipts default, explicit full opts in, and redaction warnings survive',async()=>{
 const {svc,p}=await fixture(),[r]=await seed(p.userId,1);
 const receipt:any=await svc.execute('kanvas.report.update',{reportId:r.id,expectedRevision:0,status:'investigating',note:'Verified triage'},p);expect(Object.keys(receipt).sort()).toEqual(['id','revision','status','updatedAt']);
 const full:any=await svc.execute('kanvas.report.update',{reportId:r.id,expectedRevision:1,status:'resolved',note:'Verified fix',fields:'full'},p);expect(full.description).toBe(r.description);expect(full.history).toHaveLength(2);
 const redacted:any=await svc.execute('kanvas.report.update',{reportId:r.id,expectedRevision:2,status:'open',note:'access_token=secret-value'},p);expect(redacted.redaction).toMatchObject({changed:true,fields:['note']});expect(JSON.stringify(redacted)).not.toContain('secret-value');expect(redacted.description).toBeUndefined();
});
it('batch commits all receipts or rolls back every write on stale, foreign, missing or unauthorized item',async()=>{
 const {owner,other,svc,p,q}=await fixture(),r=await seed(p.userId,3),[foreign]=await seed(q.userId,1);
 const batch=(reports:any[])=>({reports,status:'resolved',note:'Verified synthetic fix'});
 const pairs=r.map(x=>({reportId:x.id,expectedRevision:0}));
 for(const bad of [{reportId:r[1].id,expectedRevision:9},{reportId:foreign.id,expectedRevision:0},{reportId:'missing',expectedRevision:0}]){
  await expect(svc.execute('kanvas.reports.update',batch([pairs[0],bad]),p)).rejects.toBeDefined();expect(await h.runtime.store.get('report',r[0].id)).toMatchObject({revision:0,status:'open',history:[]});
 }
 const read=await h.runtime.auth.issueToken(p.userId,'read',['read']);await expect(svc.execute('kanvas.reports.update',batch(pairs),{...p,tokenId:read.token.id})).rejects.toMatchObject({code:'FORBIDDEN'});
 const s=await owner.session(),[sessionReport]=await seed(p.userId,1,s.id);success(await owner.request('POST','/api/sessions/'+s.id+'/members',{username:other.user!.username,role:'editor'}));
 await expect(svc.execute('kanvas.reports.update',batch([{reportId:sessionReport.id,expectedRevision:0}]),q)).rejects.toBeDefined();
 const selected=await h.runtime.auth.issueToken(p.userId,'selected',['read','publish'],[s.id]);
 await expect(svc.execute('kanvas.reports.update',batch([{reportId:sessionReport.id,expectedRevision:0},pairs[0]]),{...p,tokenId:selected.token.id})).rejects.toMatchObject({code:'FORBIDDEN'});
 expect(await h.runtime.store.get('report',sessionReport.id)).toMatchObject({revision:0});
 const revoked=await h.runtime.auth.issueToken(p.userId,'revoked',['read','publish']);const saved=await h.runtime.store.get<any>('token',revoked.token.id);await h.runtime.store.put('token',{...saved,revoked:true});
 await expect(svc.execute('kanvas.reports.update',batch(pairs),{...p,tokenId:revoked.token.id})).rejects.toMatchObject({code:'UNAUTHORIZED'});
 const result:any=await svc.execute('kanvas.reports.update',batch(pairs),p);expect(result).toMatchObject({atomic:true,updatedCount:3});expect(result.reports.map((x:any)=>x.revision)).toEqual([1,1,1]);expect(JSON.stringify(result)).not.toContain('PRIVATE-DESCRIPTION');
 await expect(svc.execute('kanvas.reports.update',batch(pairs),p)).rejects.toMatchObject({code:'REVISION_CONFLICT'});
 expect((await h.runtime.store.get<ReportRecord>('report',r[0].id))!.history).toHaveLength(1);
});
it('validates summary/full bounds, duplicate/oversized batches and required per-item revisions without misleading optional advice',()=>{
 expect(reportsReadSchema.safeParse({...base,fields:'full'}).success).toBe(false);expect(reportsReadSchema.safeParse({...base,limit:201}).success).toBe(false);
 expect(reportsReadSchema.safeParse({...base,createdAfter:'2026-12-02T00:00:00Z',createdBefore:'2026-12-01T00:00:00Z'}).success).toBe(false);
 const item={reportId:'r',expectedRevision:0},batch={status:'resolved',note:'Verified',reports:[item]};expect(reportsUpdateSchema.safeParse(batch).success).toBe(true);
 for(const reports of [[],[item,item],Array.from({length:101},(_,i)=>({...item,reportId:'r'+i})),[{reportId:'r'}]])expect(reportsUpdateSchema.safeParse({...batch,reports}).success).toBe(false);
 const call=resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.reports.update',arguments:{...batch,reports:[{reportId:'r'}]}});const error=safeError(call.error);expect(JSON.stringify(error)).not.toContain('omit this optional');expect(error.callShape?.requiredInputs).toContain('reports');
});
it('first error carries public call shape, nested checklist aliases and required fields without private values',()=>{
 const call=resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.checklist.update',arguments:{items:[{id:'t7',highlight:'PRIVATE-MARKER'}],privatePayload:'PRIVATE-MARKER'}});const error=safeError(call.error);expect(error.callShape?.requiredInputs).toContain('sessionId');expect(error.callShape?.fields).toContain('highlight');expect(error.callShape?.schemaComplete).toBe(true);expect(JSON.stringify(error.callShape?.inputSchema)).toContain('note');expect(JSON.stringify(error)).not.toContain('PRIVATE-MARKER');
 const overview=resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.window.overview',arguments:{}});expect(safeError(overview.error).callShape?.requiredInputs).toEqual(['windowId']);
 const large=resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.publish',arguments:{view:{template:'unknown-private-template'}}});const bounded=safeError(large.error).callShape;expect(bounded?.schemaComplete).toBeTypeOf('boolean');expect(JSON.stringify(bounded).length).toBeLessThan(17000);expect(JSON.stringify(bounded)).not.toContain('unknown-private-template');
});


it('links only explicit whole HTTP URLs without changing Unicode, fragments or query attribution',()=>{
 expect(tableCellUrl('https://example.invalid/中文?q=source#part')).toBe('https://example.invalid/中文?q=source#part');
 for(const value of ['javascript:alert(1)','data:text/html,hi','//example.invalid','https://user:password@example.invalid','[label](https://example.invalid)','https://example.invalid has text','https://example.invalid\\path','<a>hi</a>',123,null])expect(tableCellUrl(value)).toBeUndefined();
});

it.each(['modern','legacy'] as const)('%s real MCP emits summary pages, slim batches and first-error call shape',async era=>{
 const {svc,p}=await fixture();const records=await seed(p.userId,2);const grant=await h.runtime.auth.issueToken(p.userId,'summary-wire',['read','publish']);
 const options={requestInit:{headers:{Authorization:'Bearer '+grant.value}}};const client=era==='modern'?new Client({name:'summary-tests',version:'1'}):new LegacyClient({name:'summary-tests',version:'1'});
 try{
  if(client instanceof Client)await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',h.baseUrl),options));else await client.connect(new LegacyTransport(new URL('/mcp',h.baseUrl),options));
  const call=async(operationId:string,args:unknown)=>await client.callTool({name:'kanvas_operate',arguments:{operationId,arguments:args}}) as any;
  const page=await call('kanvas.reports.read',{fields:'summary',limit:200});expect(page.isError).not.toBe(true);expect(page.structuredContent.data).toMatchObject({totalCount:2,hasMore:false});expect(JSON.stringify(page)).not.toContain('PRIVATE-DESCRIPTION');
  const result=await call('kanvas.reports.update',{reports:records.map(r=>({reportId:r.id,expectedRevision:0})),status:'investigating',note:'Verified triage'});expect(result.isError).not.toBe(true);expect(result.structuredContent.data).toMatchObject({atomic:true,updatedCount:2});expect(Object.keys(result.structuredContent.data.reports[0]).sort()).toEqual(['id','revision','status','updatedAt']);
  const bad=await call('kanvas.window.overview',{});expect(bad.isError).toBe(true);expect(bad.structuredContent.error.callShape.requiredInputs).toEqual(['windowId']);
 }finally{await client.close();}
});

it('concurrent atomic batches serialize CAS, authorize mixed sessions per item and keep rollbacks invisible',async()=>{
 const {owner,svc,p}=await fixture(),s=await owner.session(),r=await seed(p.userId,2,s.id);
 const input={reports:r.map(x=>({reportId:x.id,expectedRevision:0})),status:'investigating',note:'Concurrent synthetic review'};
 const settled=await Promise.allSettled([svc.execute('kanvas.reports.update',input,p),svc.execute('kanvas.reports.update',input,p)]);
 expect(settled.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(settled.filter(x=>x.status==='rejected')).toHaveLength(1);
 for(const item of r)expect(await h.runtime.store.get('report',item.id)).toMatchObject({revision:1,history:[{note:input.note}]});
 const before=await h.runtime.store.query("SELECT count(*)::int n FROM events WHERE event_type='document.report'");
 const notifications:unknown[]=[];const detach=svc.onEvent(event=>{if(event.type==='report')notifications.push(event);});
 await expect(svc.execute('kanvas.reports.update',{...input,reports:[{reportId:r[0].id,expectedRevision:1},{reportId:r[1].id,expectedRevision:0}]},p)).rejects.toMatchObject({code:'REVISION_CONFLICT'});
 expect((await h.runtime.store.query("SELECT count(*)::int n FROM events WHERE event_type='document.report'")).rows).toEqual(before.rows);
 expect(await h.runtime.store.get('report',r[0].id)).toMatchObject({revision:1});expect(notifications).toEqual([]);detach();
});

it('HTTP batch requires CSRF and preserves slim receipt parity',async()=>{
 const {owner,p}=await fixture(),[r]=await seed(p.userId,1),body={reports:[{reportId:r.id,expectedRevision:0}],status:'investigating',note:'Synthetic review'};
 expect((await owner.request('POST','/api/reports/review',body,{csrf:null})).status).toBe(403);
 expect(await h.runtime.store.get('report',r.id)).toMatchObject({revision:0});
 const result=success(await owner.request<any>('POST','/api/reports/review',body));expect(result).toMatchObject({atomic:true,updatedCount:1});expect(result.reports[0].description).toBeUndefined();
});
