import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {FeedbackOffers,FEEDBACK_OFFER} from '../../src/server/mcp/feedback-offers.js';
import {diagnosticBatchSchema} from '../../src/shared/frontend-diagnostics.js';
import {eventProperties,eventActivityKind,rawEvent,eventContext} from '../../src/server/raw-events.js';
import {toolFailure} from '../../src/server/mcp/results.js';
import {resolveToolCall} from '../../src/server/mcp/catalog.js';
import {AppError} from '../../src/server/store.js';
describe('privacy bounded friction corrections',()=>{
 it('accepts current native window identity without accepting URLs or raw diagnostic fields',()=>{
  const batch={supportRef:randomUUID(),windowId:'native-'+randomUUID(),events:[{event:'startup'}]};
  expect(diagnosticBatchSchema.parse(batch).windowId).toBe(batch.windowId);
  for(const windowId of ['native-','native-'+ 'a'.repeat(101),'https://secret/?token=x','native-/secret'])expect(diagnosticBatchSchema.safeParse({...batch,windowId}).success).toBe(false);
  expect(diagnosticBatchSchema.safeParse({...batch,events:[{event:'js-error',message:'private'}]}).success).toBe(false);
 });
 it('offers once and marks recovery without repeating offer, even across operations',()=>{
  let time=1000;const ledger=new FeedbackOffers(()=>time);
  expect(ledger.observe('account:connection','kanvas.publish',true)).toEqual({feedbackOffer:FEEDBACK_OFFER});
  expect(ledger.observe('account:connection','kanvas.publish',true)).toEqual({});
  expect(ledger.observe('account:connection','kanvas.view.patch',false)).toEqual({frictionRecovered:true});
  expect(ledger.observe('account:connection','kanvas.publish',true)).toEqual({});
  time+=30*60_000;expect(ledger.observe('account:connection','kanvas.publish',true).feedbackOffer).toBeTruthy();
 });
 it('detects success retry streaks and discovery repetition, isolates identities, avoids feedback loops',()=>{
  const l=new FeedbackOffers();for(let i=0;i<2;i++)expect(l.observe('one','kanvas.publish',false)).toEqual({});
  expect(l.observe('one','kanvas.publish',false).feedbackOffer).toBeTruthy();
  for(let i=0;i<4;i++)expect(l.observe('two','discovery',false)).toEqual({});
  expect(l.observe('two','discovery',false).feedbackOffer).toBeTruthy();
  expect(l.observe('three','kanvas.feedback.submit',true)).toEqual({});
  expect(l.observe('three','kanvas.error.report',true)).toEqual({});
  for(const op of ['kanvas.reports.read','kanvas.report.update','kanvas.reports.update','kanvas.report.patch'])expect(l.observe('three',op,true)).toEqual({});
  expect(l.observe('three','kanvas.publish',true).feedbackOffer).toBeTruthy();
 });
 it('bounds records without evicting active dedup and never retains raw identities',()=>{
  const l=new FeedbackOffers();for(let i=0;i<5000;i++)l.observe('private-'+i,'kanvas.publish',true);
  expect(l.observe('overflow','kanvas.publish',true)).toEqual({});
  expect(l.observe('private-0','kanvas.publish',true)).toEqual({});
  expect(JSON.stringify([...(l as any).episodes.keys()])).not.toContain('private');
 });
 it('keeps MCP text and structured envelopes identical and isError intact',()=>{
  const l=new FeedbackOffers(),base={isError:true,content:[{type:'text',text:'headline'},{type:'text',text:JSON.stringify({error:{code:'INVALID_ARGUMENT'}})}],structuredContent:{error:{code:'INVALID_ARGUMENT'}}};
  const result=l.decorate(base,'identity','kanvas.publish');expect(result.isError).toBe(true);
  expect(JSON.parse((result.content[1] as any).text)).toEqual(result.structuredContent);
  expect((result.structuredContent as any).feedbackOffer).toMatch(/explicit request or consent/);
  expect((result.structuredContent as any).feedbackOffer).toMatch(/never auto-file or nag/);
 });
 it('gives static actionable live-push and connection recovery without error payloads',()=>{
  const r=toolFailure(new AppError('INVALID_VIEW','secret payload',409),undefined,'discovery','kanvas.live.push');
  expect((r.structuredContent as any).error.message).toMatch(/line, area, bar or heatmap/);expect(JSON.stringify(r)).not.toContain('secret payload');
  const c=toolFailure(new AppError('CONNECTION_ID_REQUIRED','',409));expect(JSON.stringify(c)).toContain('16–128');
 });
 it('names the publication receipt selector rather than a generic refinement failure',()=>{
  for(const args of [{sessionId:'s'},{sessionId:'s',updateId:'u',requestId:'r'}]){const call=resolveToolCall('discovery','kanvas_operate',{operationId:'kanvas.update.status',arguments:args});expect(JSON.stringify(call.error)).toContain('exactly one of updateId or requestId');}
 });
 it('records an allowlisted failure reason for legacy missing codes, never raw code text',()=>{
  expect(eventProperties({status:'failed',code:'NAVIGATION_NOT_APPLIED'})).toMatchObject({errorCode:'NAVIGATION_NOT_APPLIED',reasonKind:'known'});
  expect(eventProperties({status:'failed',code:'secret'})).toEqual({status:'failed',errorCode:'UNKNOWN_REASON',reasonKind:'unknown'});
 });
 it('labels heartbeat events without advancing activity timestamps; explicit interaction overrides',async()=>{
  const calls:any[]=[];const store={query:async(...args:any[])=>{calls.push(args);return {rows:[]};}} as any;
  expect(eventActivityKind('browser.operation','kanvas.display.update')).toBe('heartbeat');
  await rawEvent(store,'browser.operation',{userId:'u',operation:'kanvas.display.update'});
  expect(calls).toHaveLength(1);expect(calls[0][1][10]).toContain('heartbeat');
  await eventContext.run({activityKind:'interaction'},()=>rawEvent(store,'browser.operation',{userId:'u',operation:'kanvas.display.update'}));
  expect(calls).toHaveLength(3);expect(calls[1][0]).toMatch(/UPDATE users/);
 });
});
