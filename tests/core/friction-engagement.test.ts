import {afterEach,describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {startHarness,type Harness} from './harness.js';
let h:Harness;afterEach(async()=>{await h?.close();});
describe('external engagement is not heartbeat traffic',()=>{
 it('excludes heartbeat-only days, internal accounts and failed calls without rewriting history',async()=>{
  h=await startHarness();const owner=await h.account(),external=await h.account();const p={userId:owner.user!.id};h.runtime.service.accounts.serviceAdmins.add(p.userId);
  // Only disposable test users; immutable events are inserted with fixture timestamps.
  await h.runtime.store.query('UPDATE users SET is_internal=true WHERE id=$1',[p.userId]);
  const fixture=async(userId:string,operation:string,status:string,day:string,activityKind?:string)=>h.runtime.store.query('INSERT INTO events(event_id,occurred_at,user_id,event_type,operation,status,properties) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)',[randomUUID(),day+'T12:00:00Z',userId,'tool.call',operation,status,JSON.stringify(activityKind?{activityKind}:{})]);
  await fixture(external.user!.id,'kanvas.display.update','completed','2020-01-01');
  await fixture(external.user!.id,'kanvas.publish','failed','2020-01-01');
  await fixture(p.userId,'kanvas.publish','completed','2020-01-01');
  await fixture(external.user!.id,'kanvas.publish','completed','2020-01-02');
  await fixture(external.user!.id,'kanvas.display.update','completed','2020-01-02','interaction');
  const result:any=await h.runtime.service.accounts.analytics(p,{scope:'service',since:'2020-01-01T00:00:00Z',until:'2020-01-03T00:00:00Z'});
  expect(result.engagement.daily).toEqual([{date:'2020-01-02',activeAccounts:1,events:2}]);
  expect((await h.runtime.store.query("SELECT count(*)::int AS n FROM events WHERE event_type='tool.call'")).rows[0].n).toBe(5);
  await expect(h.runtime.service.accounts.analytics({userId:external.user!.id},{scope:'service'})).rejects.toMatchObject({code:'FORBIDDEN'});
 });
});
