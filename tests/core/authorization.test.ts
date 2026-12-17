import { asyncMap } from '../../src/server/async-collections.js';
import { randomUUID } from 'node:crypto';
import { afterEach } from 'vitest';
import { describe } from 'vitest';
import { expect } from 'vitest';
import { it } from 'vitest';
import { vi } from 'vitest';
import { ControlledInterpreter } from './harness.js';
import { denied } from './harness.js';
import { fact } from './harness.js';
import { PNG } from './harness.js';
import { startHarness } from './harness.js';
import { success } from './harness.js';
import type { Harness } from './harness.js';
import type { MonitoringFetchResult } from '../../src/server/monitoring.js';
import type { MonitoringFetcher } from '../../src/server/monitoring.js';
import type { MonitoringSummary } from '../../src/shared/monitoring.js';
import type { AuthPrincipal } from '../../src/server/auth.js';
import type { Token } from '../../src/server/auth.js';
import type { UpdateRecord } from '../../src/shared/types.js';

describe("authorization coverage 1", () => {


const running: Harness[] = [];
afterEach(async () => { await Promise.all((await asyncMap(running.splice(0), async h => (await h.close())))); });
async function setup(fetcher?: MonitoringFetcher) {
  let time = Date.now();
  const interpret = vi.fn(async () => { throw new Error('These source operations must not invoke the source renderer.'); });
  const fetch = vi.fn(fetcher ?? (async () => ({ statusCode: 200, latencyMs: 5, mimeType: 'application/json', body: Buffer.from('{"text":"Exact source result"}'), finalUrl: 'https://example.com/status' })));
  const h = await startHarness({ interpreter: { interpret }, monitoringOptions: { automatic: false, now: () => time, fetcher: fetch } }); running.push(h);
  const owner = await h.account(), session = await owner.session(), display = await owner.display(session.id);
  return { h, owner, session, display, interpret, fetch, advance: (ms: number) => { time += ms; } };
}
const jsonConfig = { mode: 'json', url: 'https://example.com/status', template: 'fact', mapping: { text: { $path: '/text' } }, intervalSeconds: 30, durationSeconds: 3600 };

describe("authorization contracts", () => {

  it('rechecks memberships and rejects view-only writes and unrelated-session reads', async () => {
    const { h, owner, session, display, fetch } = await setup();
    const viewer = await h.account(), stranger = await h.account();
    success(await owner.request('POST', `/api/sessions/${session.id}/members`, { username: viewer.user!.username, role: 'viewer' }));
    const path = `/api/sessions/${session.id}/monitoring`, body = { requestId: randomUUID(), displayId: display.id, expectedRevision: 0, config: jsonConfig };
    denied(await viewer.request('POST', path, body)); denied(await stranger.request('GET', path));
    success(await owner.request('POST', `/api/sessions/${session.id}/members`, { username: viewer.user!.username, role: 'editor' }));
    success(await viewer.request('POST', path, body));
    success(await owner.request('DELETE', `/api/sessions/${session.id}/members/${viewer.user!.id}`));
    await h.runtime.service.monitoring.runDue();
    expect(fetch).not.toHaveBeenCalled();
    const jobs = success(await owner.request<{jobs:MonitoringSummary[]}>('GET', path)).jobs;
    expect(jobs[0]).toMatchObject({ status: 'stopped', health: { stoppedReason: 'authorization-lost' } });
  });});
});

describe('bearer last-use write coalescing', () => {
  const running: Harness[] = [];
  afterEach(async()=>{vi.restoreAllMocks();await Promise.all(running.splice(0).map(h=>h.close()));});
  async function fixture(){
    const h=await startHarness();running.push(h);const owner=await h.account();
    const {auth,store}=h.runtime.service;
    const issued=await auth.issueToken(owner.user!.id,'Concurrent client');
    const request={get:()=> 'Bearer '+issued.value} as never;
    return {auth,store,issued,request};
  }
  it('writes once for eight concurrent stale requests and once after the interval',async()=>{
    const {auth,store,issued,request}=await fixture();
    const original=store.atomic.bind(store);let queued=0,release!:()=>void;
    const allQueued=new Promise<void>(resolve=>{release=resolve;});
    const atomic=vi.spyOn(store,'atomic').mockImplementation(async work=>{
      if(++queued===8)release();await allQueued;return original(work);
    });
    const put=vi.spyOn(store,'put');
    const principals=await Promise.all(Array.from({length:8},()=>auth.authorize(request)));
    expect(principals.every(p=>p.tokenId===issued.token.id)).toBe(true);
    const writes=()=>put.mock.calls.filter(([kind])=>kind==='token').length;
    expect(writes()).toBe(1);atomic.mockRestore();
    await auth.authorize(request);expect(writes()).toBe(1);
    const token=(await store.get<Token>('token',issued.token.id))!;
    token.lastUsedAt=new Date(Date.now()-60_000-1000).toISOString();
    await store.put('token',token);put.mockClear();
    await auth.authorize(request);expect(writes()).toBe(1);
  });
  for(const change of ['revocation','expiry','credential-expiry'] as const){
    it('rechecks '+change+' while waiting for the last-use write lock',async()=>{
      const {auth,store,issued,request}=await fixture();
      const {hash}=await import('../../src/server/auth.js');
      if(change==='credential-expiry'){
        const token={...issued.token,resource:'https://example.test/mcp'};
        await store.put('token',token);
        await store.put('oauth-access',{id:hash(issued.value),tokenId:token.id,scopes:['read'],expiresAt:Date.now()+60_000});
      }
      const original=store.atomic.bind(store);
      vi.spyOn(store,'atomic').mockImplementationOnce(async work=>{
        await original(async()=>{
        if(change==='credential-expiry')await store.put('oauth-access',{id:hash(issued.value),tokenId:issued.token.id,scopes:['read'],expiresAt:Date.now()-1});
        else {const token=(await store.get<Token>('token',issued.token.id))!;if(change==='revocation')token.revoked=true;else token.expiresAt=Date.now()-1;await store.put('token',token);}
        });
        return original(work);
      });
      await expect(auth.authorize(request)).rejects.toMatchObject({code:'UNAUTHORIZED'});
      expect((await store.get<Token>('token',issued.token.id))!.lastUsedAt).toBeUndefined();
      await expect(auth.authorize(request)).rejects.toMatchObject({code:'UNAUTHORIZED'});
    });
  }
});
