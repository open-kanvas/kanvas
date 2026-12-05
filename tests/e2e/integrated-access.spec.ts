import { randomUUID } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Page } from '@playwright/test';
import { test, expect, register, createSession, createDisplay, openViewer, sessionDetail, waitForDisplay, isolatedContext } from './support';

// Full app/API/MCP/SSE acceptance, not a standalone link module fixture.
// Only the external destination is fulfilled locally. No third-party traffic.
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
type Reply = { status: number; data?: any; code?: string };
async function business(page: Page, path: string, method = 'GET', body?: unknown): Promise<Reply> {
  if (!/^\/api\/(?:link\/open|devices(?:\/|$)|sessions\/[^/]+\/agent-keys(?:\/|$))/.test(path)) throw new Error('Unsupported acceptance API');
  return page.evaluate(async ({ path, method, body }) => {
    const me = await (await fetch('/api/auth/me', { cache: 'no-store' })).json();
    const r = await fetch(path, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Kanvas-CSRF': me.data.csrfToken }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await r.json();
    return { status: r.status, data: payload.data, code: payload.error?.code };
  }, { path, method, body });
}
async function receiver(page: Page, path: string) {
  const registered = page.waitForResponse(r => new URL(r.url()).pathname === '/api/devices/register' && r.request().method() === 'POST');
  await page.goto(path);
  const response = await registered;
  expect(response.status()).toBe(200);
  const target = (await response.json()).data as { id: string; window: { id: string } };
  await expect.poll(async () => (await business(page, '/api/devices')).data.devices.find((d: any) => d.id === target.id)?.windows.find((w: any) => w.id === target.window.id)?.connected).toBe(true);
  return target;
}
async function denyAutomaticPopup(page: Page) {
  await page.evaluate(() => {
    const native = window.open.bind(window);
    (window as any).__restoreAcceptancePopup = () => { window.open = native; };
    window.open = (() => null) as typeof window.open;
  });
}
async function mcp(secret: string, baseURL: string) {
  const client = new Client({ name: 'integrated-access-acceptance', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL), { requestInit: { headers: { Authorization: 'Bearer ' + secret } } }));
  return client;
}
async function call(client: Client, operationId: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name: 'kanvas_operate', arguments: { operationId, arguments: args } });
  expect(result.isError, operationId + ' succeeds').not.toBe(true);
  return (result.structuredContent as { data: any }).data;
}
// Node fetch keeps bearer credentials out of browser traffic/artifacts.
async function agentApi(baseURL: string, secret: string, path: string, method = 'GET', body?: unknown): Promise<Reply> {
  const response = await fetch(new URL(path, baseURL), { method, headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  return { status: response.status, data: payload.data, code: payload.error?.code };
}
for (const target of ['tab', 'window'] as const) {
  test('owned full-account link: trusted ' + target + ', isolation, honest receipt and duplicate suppression', async ({ page, context }, info) => {
    await register(page);
    const sibling = await context.newPage(), siblingTarget = await receiver(sibling, '/admin');
    const selected = await receiver(page, '/admin');
    expect(selected.id).toBe(siblingTarget.id);
    expect(selected.window.id).not.toBe(siblingTarget.window.id);
    const originalUrl = page.url(), siblingUrl = sibling.url();
    const destination = 'https://link-acceptance.invalid/' + randomUUID();
    const navigations: Array<{ referer: string | undefined }> = [];
    await context.route('https://link-acceptance.invalid/**', async route => {
      navigations.push({ referer: (await route.request().allHeaders()).referer });
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>External acceptance destination</title><h1>External acceptance destination</h1>' });
    });
    await denyAutomaticPopup(page);
    const input = { deviceId: selected.id, windowId: selected.window.id, url: destination, target, requestId: randomUUID() };
    let result = await business(page, '/api/link/open', 'POST', input);
    expect(result.status).toBe(200);
    // Observe the SAME request if the actual receiver exceeds the bounded wait.
    await expect.poll(async () => { result = await business(page, '/api/link/open', 'POST', input); return result.data?.status; }).toBe('needs_click');
    const commandId = result.data.commandId;
    expect(result.data).toMatchObject({ targetUsed: 'unknown', requestedTarget: target, evidence: 'fallback-visible' });
    const card = page.locator('[data-kanvas-link="' + commandId + '"]');
    const anchor = card.getByRole('link', { name: 'Open link-acceptance.invalid', exact: true });
    await expect(anchor).toBeVisible();
    await expect(anchor).toHaveAttribute('href', destination);
    await expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(anchor).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(sibling.locator('[data-kanvas-link]')).toHaveCount(0);
    expect(navigations).toHaveLength(0);
    await page.evaluate(() => document.addEventListener('click', event => { if ((event.target as Element)?.closest('[data-kanvas-link] a')) (window as any).__acceptanceTrustedClick = event.isTrusted; }, { capture: true }));
    await page.evaluate(() => (window as any).__restoreAcceptancePopup());
    const opened = context.waitForEvent('page');
    await anchor.click(); // Real input; NOT dispatchEvent or element.click.
    const external = await opened;
    await external.waitForURL(destination);
    await expect(external.getByRole('heading', { name: 'External acceptance destination' })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__acceptanceTrustedClick)).toBe(true);
    expect(await external.evaluate(() => ({ openerIsNull: window.opener === null, referrer: document.referrer }))).toEqual({ openerIsNull: true, referrer: '' });
    expect(navigations).toEqual([{ referer: undefined }]);
    await expect.poll(async () => { result = await business(page, '/api/link/open', 'POST', input); return result.data?.status; }).toBe('opened');
    expect(result.data).toMatchObject({ commandId, targetUsed: 'unknown', requestedTarget: target, evidence: 'isolated-context-created' });
    await expect(card).toHaveCount(0);
    const pagesBeforeRetry = context.pages().length;
    // Clear local dedupe: durable server consumption must prevent reconnect replay.
    await page.evaluate(()=>sessionStorage.clear());
    await receiver(page, originalUrl);
    result = await business(page, '/api/link/open', 'POST', input);
    expect(result.data).toMatchObject({ commandId, status: 'opened', targetUsed: 'unknown' });
    expect(context.pages()).toHaveLength(pagesBeforeRetry);
    expect(navigations).toHaveLength(1);
    expect(page.url()).toBe(originalUrl); expect(sibling.url()).toBe(siblingUrl);
    await info.attach('link-receipt', { body: JSON.stringify({ target, commandId, status: result.data.status, targetUsed: result.data.targetUsed, trustedClick: true, openerIsNull: true, refererAbsent: true, navigationCount: navigations.length }), contentType: 'application/json' });
    await external.close(); await sibling.close();
  });
}

test('owned link denies wrong owner, session key, changed duplicate and expired fallback click', async ({ page, browser, baseURL, diagnostics }, info) => {
  await register(page);
  const sessionId = await createSession(page, 'Link capability boundaries');
  const selected = await receiver(page, '/admin?session=' + sessionId);
  const input = { deviceId: selected.id, windowId: selected.window.id, url: 'https://link-acceptance.invalid/denied', requestId: randomUUID() };
  const peer = await isolatedContext(browser, info, baseURL!);
  try {
    const outsider = await peer.newPage(); diagnostics.watch(outsider); await register(outsider);
    diagnostics.allowHttp(outsider, '/api/link/open', 404);
    expect(await business(outsider, '/api/link/open', 'POST', input)).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  } finally { await peer.close(); }
  const key = await business(page, '/api/sessions/' + sessionId + '/agent-keys', 'POST', { name: 'No window control', lifetimeSeconds: 300, requestId: randomUUID() });
  expect(key.status).toBe(200);
  expect(await agentApi(baseURL!, key.data.secret, '/api/link/open', 'POST', input)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
  const client = await mcp(key.data.secret, baseURL!);
  try {
    const denied = await client.callTool({ name: 'kanvas_operate', arguments: { operationId: 'kanvas.link.open', arguments: input } });
    expect(denied.isError).toBe(true);
  } finally { await client.close(); }
  await denyAutomaticPopup(page);
  let opened = await business(page, '/api/link/open', 'POST', input);
  await expect.poll(async () => { opened = await business(page, '/api/link/open', 'POST', input); return opened.data?.status; }).toBe('needs_click');
  diagnostics.allowHttp(page, '/api/link/open', 409);
  expect(await business(page, '/api/link/open', 'POST', { ...input, url: 'https://link-acceptance.invalid/changed' })).toMatchObject({ status: 409, code: 'REQUEST_ID_CONFLICT' });
  const card = page.locator('[data-kanvas-link="' + opened.data.commandId + '"]');
  const anchor = card.getByRole('link'); await expect(anchor).toBeVisible();
  // Advance Date.now ONLY, not timers/server. Model a suspended tab waking
  // after expiry before the removal timer runs: stale trusted input must fail.
  const state = await business(page, '/api/devices');
  const command = state.data.devices.find((d: any) => d.id === selected.id).windows.find((w: any) => w.id === selected.window.id).command;
  await page.clock.setFixedTime(command.expiresAt + 1);
  await page.evaluate(() => { (window as any).__expiredOpenAttempts = 0; window.open = (() => { (window as any).__expiredOpenAttempts++; return null; }) as typeof window.open; });
  await anchor.click();
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__expiredOpenAttempts), 'Expired fallback must not even attempt a popup').toBe(0);
  expect((await business(page, '/api/link/open', 'POST', input)).data.status).not.toBe('opened');
  expect((await business(page, '/api/sessions/' + sessionId + '/agent-keys/' + key.data.keyId, 'DELETE')).status).toBe(200);
});

test('session key publishes via MCP and HTTP to real browser, reads receipt, then loses authority on revocation', async ({ page, baseURL }, info) => {
  await register(page);
  const sessionId = await createSession(page, 'Restricted agent publication');
  const display = await createDisplay(page, sessionId, 'Agent receiving browser');
  const otherSession = await createSession(page, 'Outside the key scope');
  const viewer = await openViewer(page, sessionId, display.id);
  await waitForDisplay(page, sessionId, display.id, d => d.online);
  const createInput = { name: 'Acceptance publisher', lifetimeSeconds: 300, requestId: randomUUID() };
  const created = await business(page, '/api/sessions/' + sessionId + '/agent-keys', 'POST', createInput);
  expect(created.status).toBe(200);
  const { secret, keyId } = created.data;
  expect(typeof secret === 'string' && secret.startsWith('ksa_')).toBe(true);
  const again = await business(page, '/api/sessions/' + sessionId + '/agent-keys', 'POST', createInput);
  expect(again.data.keyId).toBe(keyId);
  expect(again.data.secret === undefined && again.data.secretReturned === false).toBe(true);
  const listed = await business(page, '/api/sessions/' + sessionId + '/agent-keys');
  expect(listed.data.keys.some((k: any) => k.keyId === keyId)).toBe(true);
  expect(JSON.stringify(listed.data).includes(secret)).toBe(false);
  const client = await mcp(secret, baseURL!);
  try {
    const input = { sessionId, displayIds: [display.id], requestId: randomUUID(), view: { version: 1, template: 'fact', data: { text: 'Restricted MCP exact source 1.2300' } } };
    const first = await call(client, 'kanvas.publish', input);
    expect((await call(client, 'kanvas.publish', input)).id).toBe(first.id);
    const painted = await waitForDisplay(page, sessionId, display.id, d => d.view?.data.text === input.view.data.text && d.revision > 0 && d.appliedRevision === d.revision);
    await expect(viewer.locator('.viewer-candidate')).toContainText(input.view.data.text);
    await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision', String(painted.revision));
    const receipt = await call(client, 'kanvas.update.status', { sessionId, updateId: first.id });
    expect(receipt).toMatchObject({ id: first.id, status: 'applied' });
    expect(receipt.revisions[display.id]).toBe(painted.revision);
    const owned = (await sessionDetail(page, sessionId)).updates.find(u => u.id === first.id)!;
    expect(owned.status).toBe('applied'); expect((owned as any).agentKeyId).toBe(keyId);
    const read = await agentApi(baseURL!, secret, '/api/sessions/' + sessionId);
    expect(read.status).toBe(200);
    expect(read.data.displays.find((d: any) => d.id === display.id).view.data.text).toBe(input.view.data.text);
    expect(await agentApi(baseURL!, secret, '/api/sessions/' + otherSession)).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    const httpInput = { sessionId, displayIds: [display.id], requestId: randomUUID(), view: { version: 1, template: 'fact', data: { text: 'Restricted HTTP publication reaches the actual browser' } } };
    const http = await agentApi(baseURL!, secret, '/api/sessions/' + sessionId + '/submit', 'POST', httpInput);
    expect(http.status).toBe(200);
    const second = await waitForDisplay(page, sessionId, display.id, d => d.view?.data.text === httpInput.view.data.text && d.revision > painted.revision && d.appliedRevision === d.revision);
    await expect(viewer.locator('.viewer-candidate')).toContainText(httpInput.view.data.text);
    await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision', String(second.revision));
    expect(await call(client, 'kanvas.update.status', { sessionId, updateId: http.data.id })).toMatchObject({ id: http.data.id, status: 'applied' });
    // Canonical checklist attribution grants only nondeleting owned deltas.
    const checklistPublish = await call(client, 'kanvas.publish', { sessionId, displayIds: [display.id], requestId: randomUUID(), view: {version:1,template:'checklist',data:{items:[{id:'agent-one',title:'Restricted checklist survives disconnect'},{id:'agent-two',title:'Second exact item'}]}} });
    const checklistDisplay = await waitForDisplay(page,sessionId,display.id,d=>d.view?.template==='checklist'&&d.appliedRevision===d.revision);
    const checklistId=checklistDisplay.view!.data.checklistId;
    await expect(viewer.locator('.viewer-candidate [data-task-id="agent-one"]')).toBeVisible();
    expect((await call(client,'kanvas.checklist.read',{sessionId,checklistId})).items[0].title).toBe('Restricted checklist survives disconnect');
    const delta={sessionId,checklistId,expectedRevision:0,requestId:randomUUID(),check:['agent-one']};
    const updated=await call(client,'kanvas.checklist.update',delta);
    expect(updated.revision).toBe(1);expect(await call(client,'kanvas.checklist.update',delta)).toEqual(updated);
    await expect(viewer.locator('.viewer-candidate [data-task-id="agent-one"]')).toHaveClass(/is-done/);
    const finalDisplay=await waitForDisplay(page,sessionId,display.id,d=>d.revision>checklistDisplay.revision&&d.appliedRevision===d.revision);
    expect(await call(client,'kanvas.update.status',{sessionId,updateId:checklistPublish.id})).toMatchObject({status:'applied'});
    expect((await business(page, '/api/sessions/' + sessionId + '/agent-keys/' + keyId, 'DELETE')).data.revoked).toBe(true);
    expect(await agentApi(baseURL!, secret, '/api/sessions/' + sessionId)).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    expect(await agentApi(baseURL!, secret, '/api/sessions/' + sessionId + '/submit', 'POST', httpInput)).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    // Existing MCP transport, not just fresh connections, loses authority.
    let rejected = false;
    try { const response = await client.callTool({ name: 'kanvas_operate', arguments: { operationId: 'kanvas.session.state', arguments: { sessionId } } }); rejected = response.isError === true; }
    catch { rejected = true; }
    expect(rejected).toBe(true);
    expect((await sessionDetail(page, sessionId)).displays.find(d => d.id === display.id)!.revision).toBe(finalDisplay.revision);
    await expect(viewer.locator('.viewer-candidate [data-task-id="agent-one"]')).toHaveClass(/is-done/);
    await info.attach('agent-publication-receipts', { body: JSON.stringify({ sessionId, displayId: display.id, keyId, mcpUpdateId: first.id, httpUpdateId: http.data.id, revisions: [painted.revision, second.revision], status: 'applied', revoked: true }), contentType: 'application/json' });
  } finally { await client.close(); await viewer.close(); }
});

test('session key expiry denies HTTP read and publication', async ({ page, baseURL }) => {
  await register(page);
  const sessionId = await createSession(page, 'Expiring restricted key'), display = await createDisplay(page, sessionId, 'Expiry target');
  const created = await business(page, '/api/sessions/' + sessionId + '/agent-keys', 'POST', { name: 'Short lived', lifetimeSeconds: 2, requestId: randomUUID() });
  expect(created.status).toBe(200);
  const { secret, expiresAt } = created.data;
  await expect.poll(() => Date.now(), { timeout: 5000 }).toBeGreaterThan(expiresAt);
  expect(await agentApi(baseURL!, secret, '/api/sessions/' + sessionId)).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  expect(await agentApi(baseURL!, secret, '/api/sessions/' + sessionId + '/submit', 'POST', { sessionId, displayIds: [display.id], requestId: randomUUID(), view: { version: 1, template: 'fact', data: { text: 'Expired key must never publish' } } })).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  expect((await sessionDetail(page, sessionId)).displays.find(d => d.id === display.id)!.revision).toBe(0);
});

test('native anchor works with popup helper denied and superseding overview clears fallback',async({page,context})=>{
 await register(page);const selected=await receiver(page,'/admin');await denyAutomaticPopup(page);
 const destination='https://link-native.invalid/'+randomUUID();await context.route('https://link-native.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<h1>Native fallback</h1>'}));
 const input={deviceId:selected.id,windowId:selected.window.id,url:destination,requestId:randomUUID()};
 await business(page,'/api/link/open','POST',input);const anchor=page.locator('[data-kanvas-link] a');await expect(anchor).toBeVisible();
 const opened=context.waitForEvent('page');await anchor.click();const external=await opened;await external.waitForURL(destination);expect(await external.evaluate(()=>({opener:window.opener===null,referrer:document.referrer}))).toEqual({opener:true,referrer:''});
 expect((await business(page,'/api/link/open','POST',input)).data.status).toBe('needs_click');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kanvas:window-command',{detail:{command:{id:'test-superseding-viewport',destination:'viewport',viewport:{scale:1}}}})));
 await expect(page.locator('[data-kanvas-link]')).toHaveCount(0);await external.close();
});
