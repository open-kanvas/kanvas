import {afterEach,describe,it,expect} from 'vitest';
import {harness} from './harness.js';
const running:Awaited<ReturnType<typeof harness>>[]=[];
afterEach(async()=>{for(const h of running.splice(0))await h.close();});
describe('consent-only friction offers on the wire',()=>{
 it.each(['modern','legacy'] as const)('%s deduplicates failure/recovery across operation and discovery envelopes',async era=>{
  const h=await harness();running.push(h);const {client}=await h[era](h.service.issue('owner'));
  const bad=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.publish',arguments:{privateSecret:'do-not-echo'}}});
  expect(bad.isError).toBe(true);expect((bad.structuredContent as any).feedbackOffer).toMatch(/explicit request or consent/);
  expect(JSON.stringify(bad)).not.toMatch(/do-not-echo/);
  const recovered=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.session.state',arguments:{sessionId:'alpha'}}});
  expect(recovered.isError).not.toBe(true);expect((recovered.structuredContent as any).frictionRecovered).toBe(true);expect((recovered.structuredContent as any).feedbackOffer).toBeUndefined();
  const discovery=await client.callTool({name:'kanvas_discover',arguments:{catalog:'invalid'}});
  expect(discovery.isError).toBe(true);expect((discovery.structuredContent as any).feedbackOffer).toBeUndefined();
  expect(h.service.calls.map(x=>x.name)).toEqual(['kanvas.session.state']);
 },30000);
 it.each(['modern','legacy'] as const)('%s offers on first discovery error and marks successful recovery without execution',async era=>{
  const h=await harness();running.push(h);const {client}=await h[era](h.service.issue('owner'));
  const bad=await client.callTool({name:'kanvas_discover',arguments:{catalog:'invalid'}});expect((bad.structuredContent as any).feedbackOffer).toBeTruthy();
  const good=await client.callTool({name:'kanvas_discover',arguments:{catalog:'operations',action:'get',id:'kanvas.publish'}});
  expect(good.isError).not.toBe(true);expect((good.structuredContent as any).frictionRecovered).toBe(true);expect(h.service.calls).toHaveLength(0);
 },30000);
});

it.each(['modern','legacy'] as const)('%s canonical aliases recover without duplicating consent offers',async era=>{
 const h=await harness();running.push(h);const {client}=await h[era](h.service.issue('owner'));
 const bad=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.navigation.control',arguments:{sessionId:'alpha',displayId:'one',displayIds:['two'],navigation:{action:'zoom',zoom:1.25},requestId:'conflict'}}});
 expect(bad.isError).toBe(true);expect((bad.structuredContent as any).feedbackOffer).toMatch(/consent/);expect(h.service.calls).toHaveLength(0);
 const good=await client.callTool({name:'kanvas_operate',arguments:{operationId:'kanvas.navigation.control',arguments:{sessionId:'alpha',displayIds:['one'],navigation:{action:'zoom',zoom:1.25},requestId:'normalized'}}});
 expect(good.isError).not.toBe(true);expect((good.structuredContent as any).feedbackOffer).toBeUndefined();expect((good.structuredContent as any).frictionRecovered).toBe(true);
 expect(h.service.calls[0].args).toMatchObject({displayId:'one',navigation:{action:'zoom',scale:1.25}});expect(h.service.calls[0].args).not.toHaveProperty('displayIds');expect(h.service.calls[0].args.navigation).not.toHaveProperty('zoom');
});
