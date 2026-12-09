import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {afterEach,expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,type Harness,success} from './harness';
import type {ReportRecord} from '../../src/shared/reports';
import {reportsUpdateSchema,reportPatchSchema} from '../../src/shared/reports';
import {guideFor} from '../../src/server/mcp/guide';
import {feedbackOperations} from '../../src/server/mcp/operation-domains/feedback';
import {validationIssues} from '../../src/server/input-errors';
import {resolveToolCall} from '../../src/server/mcp/catalog';
import {safeError} from '../../src/server/mcp/results';
import {operationCatalog} from '../../src/server/mcp/discovery';

let h:Harness;afterEach(async()=>{await h?.close();});
const PRIVATE='PRIVATE-SUBMITTED-MARKER';
const canonical=(id:string)=>'kanvas_operate with operationId:"'+id+'" and arguments:{\u2026}';
async function seed(authorId:string,n:number){const records:ReportRecord[]=[];await h.runtime.store.atomic(async()=>{for(let i=0;i<n;i++){const r:ReportRecord={id:randomUUID(),accountId:authorId,authorId,kind:'feedback',status:'open',revision:0,title:'Bulk '+i,description:'PRIVATE-DESCRIPTION '+i,createdAt:new Date(Date.UTC(2026,11,1)+i*60000).toISOString(),updatedAt:'2026-12-07T00:00:00.000Z',history:[],context:{},redacted:false};await h.runtime.store.put('report',r);records.push(r);}});return records;}

it('feedback guide lists every canonical feedback operation, including bulk reports.update, exactly once',()=>{
 const guide=guideFor('feedback') as {operations:string[];instructions:string};
 expect(guide.operations).toContain(canonical('kanvas.reports.update'));
 // Canonical report operations: every feedback-domain operation plus reports.read, and nothing that does not exist.
 expect([...guide.operations].sort()).toEqual([...feedbackOperations.map(op=>op.name),'kanvas.reports.read'].map(canonical).sort());
 const ids=new Set(operationCatalog().map(x=>x.id));for(const line of guide.operations)expect(ids.has(/operationId:"([^"]+)"/.exec(line)![1]),line).toBe(true);
 expect(new Set(guide.operations).size).toBe(guide.operations.length);
 // Prose may not mention a report operation that the operations list omits.
 for(const op of feedbackOperations){const short=op.name.replace(/^kanvas\./,'');if(guide.instructions.includes(short+' ')||guide.instructions.includes(op.name))expect(guide.operations,op.name).toContain(canonical(op.name));}
 expect(guide.instructions).toContain('reports.update accepts up to 100 unique');
});

it('schema-less diagnostics name nested bulk and patch fields without echoing submitted keys or values',()=>{
 const bad={status:'resolved',note:'n',reports:[{reportId:'a',expectedRevision:PRIVATE},{reportId:'b',[PRIVATE+'Key']:PRIVATE},{reportId:'c'}]};
 const parsed=reportsUpdateSchema.safeParse(bad);expect(parsed.success).toBe(false);
 for(const schema of [undefined,reportsUpdateSchema]){
  const issues=validationIssues(parsed.error!,'',bad,true,schema),text=JSON.stringify(issues);
  expect(issues.map(i=>i.path)).toEqual(expect.arrayContaining(['reports[0].expectedRevision','reports[2].expectedRevision','reports[1].<record-key>']));
  expect(text).not.toContain('<record-key>[');expect(text).not.toContain(PRIVATE);
  expect(issues.find(i=>i.path==='reports[2].expectedRevision')).toMatchObject({expected:'number',received:'missing'});
  expect(issues.find(i=>i.path==='reports[0].expectedRevision')?.problem).toMatch(/non-negative integer/);
  expect(text).not.toMatch(/omit this optional/);
 }
 const patch={reportId:'a',note:'x',title:'t'.repeat(161),[PRIVATE]:'v'};const p=reportPatchSchema.safeParse(patch);
 const patchText=JSON.stringify(validationIssues(p.error!,'',patch,true));expect(patchText).toContain('"path":"title"');expect(patchText).not.toContain(PRIVATE);
});

it('bulk wire errors suggest a near-miss item field, list allowed item fields and keep private keys redacted',()=>{
 const args={status:'resolved',note:'n',reports:[{reportId:'a',expectedRevison:0},{reportId:'b',expectedRevision:0,[PRIVATE]:PRIVATE}]};
 const error=safeError(resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.reports.update',arguments:args}).error);const text=JSON.stringify(error);
 expect(text).not.toContain(PRIVATE);
 expect(error.issues).toEqual(expect.arrayContaining([expect.objectContaining({path:'reports[0].expectedRevison',hint:'Did you mean expectedRevision?',allowedFields:['reportId','expectedRevision']}),expect.objectContaining({path:'reports[1].<record-key>'})]));
 expect(error.callShape?.requiredInputs).toEqual(['reports','status','note']);
});

it('HTTP bulk validation and stale revisions are actionable, private, atomic and name the stale item',async()=>{
 h=await startHarness();const owner=await h.account(),p={userId:owner.user!.id},r=await seed(p.userId,3);
 const invalid=await owner.request<any>('POST','/api/reports/review',{status:'resolved',note:'Verified',reports:[{reportId:r[0].id,expectedRevision:0},{reportId:r[1].id,expectedRevision:PRIVATE}]});
 expect(invalid.status).toBe(400);const invalidBody=JSON.parse(invalid.text);expect(invalid.text).not.toContain(PRIVATE);
 expect(invalidBody.error.issues).toEqual(expect.arrayContaining([expect.objectContaining({path:'reports[1].expectedRevision'})]));
 // Advance one item so the batch below is stale only at index 2.
 success(await owner.request('PATCH','/api/reports/'+r[2].id,{expectedRevision:0,status:'investigating',note:'Single review'}));
 const note='Batch note '+PRIVATE;
 const stale=await owner.request<any>('POST','/api/reports/review',{status:'resolved',note,reports:r.map(x=>({reportId:x.id,expectedRevision:0}))});
 expect(stale.status).toBe(409);const body=JSON.parse(stale.text).error;
 expect(body).toMatchObject({code:'REVISION_CONFLICT',currentRevision:1});
 expect(body.message).toContain('reports[2]');expect(body.message).toMatch(/rolled back/i);expect(body.message).toMatch(/expectedRevision/);
 expect(body.message).not.toMatch(/omit the guard/i);expect(stale.text).not.toContain(PRIVATE);expect(stale.text).not.toContain('PRIVATE-DESCRIPTION');
 for(const item of r.slice(0,2))expect(await h.runtime.store.get('report',item.id)).toMatchObject({revision:0,status:'open',history:[]});
 const retried=success(await owner.request<any>('POST','/api/reports/review',{status:'resolved',note:'Verified',reports:[{reportId:r[0].id,expectedRevision:0},{reportId:r[2].id,expectedRevision:1}]}));
 expect(retried).toMatchObject({atomic:true,updatedCount:2});
});

it('slim update receipts hold end to end: HTTP single, HTTP bulk with redaction, real MCP single, and explicit full opt-in',async()=>{
 h=await startHarness();const owner=await h.account(),p={userId:owner.user!.id},r=await seed(p.userId,3);const slim=['id','revision','status','updatedAt'];
 const single=success(await owner.request<any>('PATCH','/api/reports/'+r[0].id,{expectedRevision:0,status:'investigating',note:'Verified triage'}));
 expect(Object.keys(single).sort()).toEqual(slim);expect(single).toMatchObject({id:r[0].id,revision:1,status:'investigating'});
 const bulk=success(await owner.request<any>('POST','/api/reports/review',{status:'investigating',note:'access_token=secret-value-123',reports:[{reportId:r[1].id,expectedRevision:0},{reportId:r[2].id,expectedRevision:0}]}));
 expect(Object.keys(bulk).sort()).toEqual(['atomic','reports','updatedCount']);expect(bulk).toMatchObject({atomic:true,updatedCount:2});
 for(const receipt of bulk.reports){expect(Object.keys(receipt).sort()).toEqual([...slim,'redaction'].sort());expect(receipt.redaction).toMatchObject({changed:true,fields:['note']});}
 expect(JSON.stringify(bulk)).not.toContain('secret-value-123');expect(JSON.stringify(bulk)).not.toContain('PRIVATE-DESCRIPTION');
 const grant=await h.runtime.auth.issueToken(p.userId,'slim-wire',['read','publish']);const client=new Client({name:'slim-receipts',version:'1'});
 try{
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',h.baseUrl),{requestInit:{headers:{Authorization:'Bearer '+grant.value}}}));
  const result=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.report.update',arguments:{reportId:r[0].id,expectedRevision:1,status:'resolved',note:'Verified fix'}}}) as any;
  expect(result.isError).not.toBe(true);expect(Object.keys(result.structuredContent.data).sort()).toEqual(slim);expect(JSON.stringify(result)).not.toContain('PRIVATE-DESCRIPTION');
 }finally{await client.close();}
 const full=success(await owner.request<any>('PATCH','/api/reports/'+r[0].id,{expectedRevision:2,status:'open',note:'Reopened',fields:'full'}));
 expect(full.description).toBe(r[0].description);expect(full.history).toHaveLength(3);
});
