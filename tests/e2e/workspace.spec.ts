import { randomUUID } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import type { DatasetRecord, UpdateRecord, ViewSpec } from '../../src/shared/types';
import {
  captureDisplay, createDisplay, createSession, expect, expectFullSurface, isolatedContext,
  login, openViewer, publishPrepared, register, sessionApi, sessionDetail,
  signOutWorkspace, test, viewerPath, waitForDisplay,
} from './support';

const fact = (text: string): ViewSpec => ({
  version: 1, template: 'fact', data: { text },

});
const checklist: ViewSpec = {
  version: 1, template: 'checklist', title: 'Ready to build',
  data: { items: [
    { id: 'evidence', text: 'Prepare the evidence', checked: false },
    { id: 'source', text: 'Confirm the source', checked: false },
  ] },

};

test('shared checklist conflicts are rejected, controls work, feedback stays pending and clears are acknowledged', async ({ page, diagnostics }, testInfo) => {
  await register(page);
  const sessionId = await createSession(page, 'Shared decisions');
  const display = await createDisplay(page, sessionId, 'Shared checklist');
  await publishPrepared(page, sessionId, [display.id], checklist);
  const first = await openViewer(page, sessionId, display.id);
  const second = await openViewer(page, sessionId, display.id);
  // Two real viewers can finish painting the previous revision after the other
  // viewer has changed it. The ACK must reject that stale revision with 409;
  // the dedicated delayed-ACK case below verifies its code and quiet recovery.
  const appliedPath = `/api/sessions/${sessionId}/displays/${display.id}/applied`;
  diagnostics.allowHttp(first, appliedPath, 409);
  diagnostics.allowHttp(second, appliedPath, 409);
  const firstEvidence = first.getByRole('checkbox', { name: 'Prepare the evidence', exact: true });
  const secondSource = second.getByRole('checkbox', { name: 'Confirm the source', exact: true });
  await expect(firstEvidence).toBeEnabled();
  await firstEvidence.click();
  await expect(firstEvidence).toBeChecked();
  await expect(second.getByRole('checkbox', { name: 'Prepare the evidence', exact: true })).toBeChecked();
  const beforeRace = await waitForDisplay(page, sessionId, display.id, item => item.appliedRevision === item.revision && item.revision > 1);

  // Delay only the outgoing shared edit, allowing another real viewer to advance the revision.
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let requested!: (revision: number) => void;
  const outgoing = new Promise<number>(resolve => { requested = resolve; });
  const editPath = `/api/sessions/${sessionId}/displays/${display.id}/respond`;
  const intercept = async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const body = route.request().postDataJSON() as { revision: number };
    requested(body.revision);
    await held;
    await route.continue();
  };
  diagnostics.allowHttp(second, editPath, 409);
  await second.route(`**${editPath}`, intercept);
  try {
    await secondSource.click();
    expect(await outgoing).toBe(beforeRace.revision);
    await firstEvidence.click();
    await expect(firstEvidence).not.toBeChecked();
    const currentRace = await waitForDisplay(page, sessionId, display.id, item => item.revision > beforeRace.revision);
    const rejected = second.waitForResponse(response => response.url().endsWith(editPath) && response.request().method() === 'POST');
    release();
    expect((await rejected).status()).toBe(409);
    await expect(second.getByRole('region', { name: 'Ready to build' }).getByRole('alert')).toHaveText(`Revision conflict: state changed; current revision is ${currentRace.revision}. Retry with this revision, or omit the guard to apply to current state. Another concurrent write may still conflict.`);
    await expect(secondSource).not.toBeChecked();
    await expect(second.getByRole('checkbox', { name: 'Prepare the evidence', exact: true })).not.toBeChecked();
  } finally {
    release();
    await second.unroute(`**${editPath}`, intercept);
  }
  await secondSource.click();
  await expect(secondSource).toBeChecked();
  await expect(first.getByRole('checkbox', { name: 'Confirm the source', exact: true })).toBeChecked();
  await captureDisplay(first, testInfo, 'shared-checklist');

  await first.getByRole('button', { name: 'Display controls', exact: true }).click();
  await first.getByRole('button', { name: 'Hold this view', exact: true }).click();
  await expect(first.getByRole('status')).toContainText('Held');
  const heldUpdate = await publishPrepared(page, sessionId, [display.id], fact('This held update must not replace the checklist.'));
  await expect.poll(async () => (await sessionDetail(page, sessionId)).updates.find(item => item.id === heldUpdate.id)?.status).toBe('held');
  await expect(first.getByRole('checkbox', { name: 'Confirm the source', exact: true })).toBeChecked();
  await first.getByRole('button', { name: 'Resume updates', exact: true }).click();
  await expect(first.locator('.viewer-status')).toHaveCount(0);
  await first.getByRole('button', { name: 'Display controls', exact: true }).click();

  const interactive: ViewSpec = { ...fact('The next move is yours.'), actions: [{ id: 'next-step', label: 'Ask the connected agent', kind: 'button' }] };
  await publishPrepared(page, sessionId, [display.id], interactive);
  const action = first.getByRole('button', { name: 'Ask the connected agent', exact: true });
  await expect(action).toBeEnabled();
  await action.click();
  await expect(first.getByRole('status')).toHaveText('Sent · awaiting acknowledgement');
  const feedback = (await sessionDetail(page, sessionId)).interactions.find(item => item.actionId === 'next-step');
  expect(feedback).toMatchObject({ displayId: display.id, status: 'pending', value: true });
  expect(feedback!.revision).toBe((await sessionDetail(page, sessionId)).displays.find(item => item.id === display.id)!.revision);

  const clear = await sessionApi<UpdateRecord>(page, `/api/sessions/${sessionId}/clear`, 'POST', { displayIds: [display.id], requestId: randomUUID() });
  expect(clear.status).toBeGreaterThanOrEqual(200);
  expect(clear.status).toBeLessThan(300);
  await expect(first.getByRole('heading', { name: 'Ready when you are.' })).toBeVisible();
  await expect(second.getByRole('heading', { name: 'Ready when you are.' })).toBeVisible();
  await waitForDisplay(page, sessionId, display.id, item => item.view === null && item.revision > beforeRace.revision && item.appliedRevision === item.revision);
  await expectFullSurface(first);
});

test('member viewer responses, no editing authority, live revocation and logout remove private content', async ({ page, browser, baseURL, diagnostics }, testInfo) => {
  await register(page);
  const sessionId = await createSession(page, 'Invitation only');
  const display = await createDisplay(page, sessionId, 'Private shared view');
  const privateView: ViewSpec = { ...checklist, title: 'Private acceptance content' };
  await publishPrepared(page, sessionId, [display.id], privateView);

  const guestContext = await isolatedContext(browser, testInfo, baseURL!);
  try {
    const guest = await guestContext.newPage();
    diagnostics.watch(guest);
    const account = await register(guest);
    const guestId=(await sessionApi<{user:{id:string}}>(guest,'/api/auth/me')).data!.user.id;
    await signOutWorkspace(guest);
    expect((await sessionApi(page,'/api/sessions/'+sessionId+'/members','POST',{username:account.username,role:'viewer'})).status).toBe(200);

    await login(guest, account, viewerPath(sessionId, display.id));
    await expect(guest.getByRole('region', { name: 'Private acceptance content', exact: true })).toBeVisible();
    const responseControl = guest.getByRole('checkbox', { name: 'Prepare the evidence', exact: true });
    await expect(responseControl).toBeEnabled();
    await responseControl.click();
    await expect(responseControl).toBeChecked();
    await guest.getByRole('button', { name: 'Display controls', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Hold this view', exact: true })).toHaveCount(0);
    // The response added a retained position. Browsing its predecessor is
    // private and read-only, and must not restore the shared checklist.
    const sharedAfterResponse = (await sessionDetail(page, sessionId)).displays.find(item => item.id === display.id)!;
    await guest.getByRole('button', { name: 'Previous view', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Back to live', exact: true })).toBeVisible();
    await expect(responseControl).toBeDisabled();
    const stillShared = (await sessionDetail(page, sessionId)).displays.find(item => item.id === display.id)!;
    expect(stillShared.revision).toBe(sharedAfterResponse.revision);
    expect(stillShared.view).toEqual(sharedAfterResponse.view);
    await guest.getByRole('button', { name: 'Back to live', exact: true }).click();
    await expect(responseControl).toBeEnabled();
    await expect(responseControl).toBeChecked();
    await expectFullSurface(guest);

    diagnostics.allowHttp(guest, `/api/sessions/${sessionId}`, 403);
    diagnostics.allowHttp(guest, `/api/sessions/${sessionId}`, 404);
    expect((await sessionApi(page,'/api/sessions/'+sessionId+'/members/'+guestId,'DELETE')).status).toBe(200);
    await expect(guest.getByRole('heading', { name: 'This display is unavailable.', exact: true })).toBeVisible();
    await expect(guest.getByText('Private acceptance content', { exact: true })).toHaveCount(0);
    await expect(guest.getByRole('checkbox', { name: 'Prepare the evidence', exact: true })).toHaveCount(0);
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'This display is unavailable.', exact: true })).toBeVisible();
    await expect(guest.getByText('Private acceptance content', { exact: true })).toHaveCount(0);

    await guest.getByRole('button', { name: 'Display controls', exact: true }).click();
    await guest.getByRole('button', { name: 'Sign out of this screen', exact: true }).click();
    await expect(guest.getByRole('heading', { name: 'Sign in on this screen', exact: true })).toBeVisible();
    await expect(guest).toHaveURL(new URL('/',baseURL!).href);
    await expect(guest.getByText('Private acceptance content', { exact: true })).toHaveCount(0);
    await expect(guest.locator('.render-surface')).toHaveCount(0);
    await guest.reload();
    await expect(guest.getByRole('heading', { name: 'Sign in on this screen', exact: true })).toBeVisible();
    await expect(guest).toHaveURL(new URL('/',baseURL!).href);
    await expect(guest.getByText('Private acceptance content', { exact: true })).toHaveCount(0);
  } finally { await guestContext.close(); }
});

test('disconnected viewer hides cached content, reconnects to the newest state and keeps the explicit theme', async ({ page, browser, baseURL, diagnostics }, testInfo) => {
  const account = await register(page);
  const sessionId = await createSession(page, 'Connection continuity');
  const display = await createDisplay(page, sessionId, 'Resilient surface');
  await publishPrepared(page, sessionId, [display.id], fact('The last received view stays useful.'));
  const viewerContext = await isolatedContext(browser, testInfo, baseURL!);
  let viewer: Page | undefined;
  try {
    viewer = await viewerContext.newPage();
    diagnostics.watch(viewer);
    await login(viewer, account, viewerPath(sessionId, display.id));
    await expect(viewer.locator('.fact-text')).toHaveText('The last received view stays useful.');
    const initial = await waitForDisplay(page, sessionId, display.id, item => item.appliedRevision === item.revision);
    diagnostics.allowOffline(viewer);
    await viewerContext.setOffline(true);
    await expect(viewer.locator('.device-privacy-screen')).toHaveAttribute('data-privacy-state','offline');
    await expect(viewer.getByRole('status')).toHaveText('Reconnecting…');
    await expect(viewer.locator('.fact-text,.render-surface')).toHaveCount(0);
    await publishPrepared(page, sessionId, [display.id], fact('The current view arrives after reconnect.'));
    // A delayed acknowledgement must not mark the newer, unseen revision applied.
    const staleAck = await sessionApi(page, `/api/sessions/${sessionId}/displays/${display.id}/applied`, 'POST', { revision: initial.revision });
    expect(staleAck).toMatchObject({ status: 409, code: 'REVISION_CONFLICT' });
    const offline = (await sessionDetail(page, sessionId)).displays.find(item => item.id === display.id)!;
    expect(offline.revision).toBeGreaterThan(initial.revision);
    expect(offline.appliedRevision).toBe(initial.revision);
    await expect(viewer.locator('.fact-text,.render-surface')).toHaveCount(0);
    await viewerContext.setOffline(false);
    await expect(viewer.locator('.viewer-candidate .fact-text')).toHaveText('The current view arrives after reconnect.');
    await expect(viewer.locator('.viewer-candidate .fact-text')).toBeVisible();
    const reconnected = await waitForDisplay(page, sessionId, display.id, item => item.appliedRevision === item.revision);
    await expect(viewer.locator('.viewer-shell')).toHaveAttribute('data-rendered-revision', String(reconnected.revision));
    await expect(viewer.locator('.viewer-status')).toHaveCount(0);

    const config=(await sessionDetail(page,sessionId)).session;expect((await sessionApi(page,'/api/sessions/'+sessionId+'/config','PATCH',{expectedRevision:config.configRevision,config:{theme:'light'}})).status).toBe(200);
    await expect(viewer.locator('.viewer-shell')).not.toHaveAttribute('data-mode');
    await expect(viewer.locator('.viewer-shell')).toHaveClass(/theme-light/);
    await publishPrepared(page, sessionId, [display.id], fact('An explicit theme survives a new visual.'));
    await expect(viewer.locator('.viewer-candidate .fact-text')).toHaveText('An explicit theme survives a new visual.');
    await expect(viewer.locator('.viewer-candidate .fact-text')).toBeVisible();
    const detail = await sessionDetail(page, sessionId);
    expect(detail.session.config).toMatchObject({ theme: 'light' });
    await expect(viewer.locator('.viewer-shell')).not.toHaveAttribute('data-mode');
    await captureDisplay(viewer, testInfo, 'reconnected-light-surface');
  } finally {
    await viewerContext.setOffline(false);
    await viewerContext.close();
  }
});

test('a delayed authorized snapshot cannot restore content after the session ends', async ({ page, diagnostics }) => {
  await register(page);
  const sessionId = await createSession(page, 'Final means final');
  const display = await createDisplay(page, sessionId, 'Closing surface');
  await publishPrepared(page, sessionId, [display.id], fact('Private content before closure.'));
  const viewer = await openViewer(page, sessionId, display.id);
  await expect(viewer.locator('.fact-text')).toHaveText('Private content before closure.');
  await waitForDisplay(page, sessionId, display.id, item => item.appliedRevision === item.revision);

  const path = `/api/sessions/${sessionId}`;
  const snapshotUrl = (url: URL) => url.pathname === path && url.searchParams.get('displayId') === display.id;
  let release!: () => void, captured!: () => void, captureFailed!: (error: unknown) => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const snapshotCaptured = new Promise<void>((resolve, reject) => { captured = resolve; captureFailed = reject; });
  let holdNext = true;
  const intercept = async (route: Route) => {
    if (route.request().method() !== 'GET' || !holdNext) return route.continue();
    holdNext = false;
    try {
      // Fetch while access is valid, but deliver the actual response after the ended event.
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      captured();
      await held;
      await route.fulfill({ response });
    } catch (error) { captureFailed(error); throw error; }
  };
  await viewer.route(snapshotUrl, intercept);
  for (const target of [page, viewer]) {
    diagnostics.allowHttp(target, path, 403);
    diagnostics.allowHttp(target, path, 404);
    diagnostics.allowHttp(target, path, 410);
  }
  try {
    await publishPrepared(page, sessionId, [display.id], fact('This snapshot arrived too late.'));
    await snapshotCaptured;
    const ended = await sessionApi(page, `${path}/end`, 'POST', {});
    expect(ended.status).toBe(200);
    await expect(viewer.getByRole('heading', { name: 'This display is unavailable.', exact: true })).toBeVisible();

    const arrived = viewer.waitForResponse(response => snapshotUrl(new URL(response.url())));
    release();
    const response = await arrived;
    expect(response.status()).toBe(200);
    await response.finished();
    await viewer.evaluate(() => new Promise<void>(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await expect(viewer.getByRole('heading', { name: 'This display is unavailable.', exact: true })).toBeVisible();
    await expect(viewer.locator('.render-surface')).toHaveCount(0);
    await expect(viewer.getByText('Private content before closure.', { exact: true })).toHaveCount(0);
    await expect(viewer.getByText('This snapshot arrived too late.', { exact: true })).toHaveCount(0);
  } finally {
    release();
    await viewer.unroute(snapshotUrl, intercept);
  }
});

test('a stale viewer acknowledgement refreshes the newer view without an editing warning', async ({ page, diagnostics }) => {
  await register(page);
  const sessionId = await createSession(page, 'Acknowledge the current view');
  const display = await createDisplay(page, sessionId, 'Ordered acknowledgements');
  await publishPrepared(page, sessionId, [display.id], fact('The first view was painted.'));
  await waitForDisplay(page, sessionId, display.id, item => item.view?.template === 'fact');
  const viewer = await page.context().newPage();
  const appliedPath = `/api/sessions/${sessionId}/displays/${display.id}/applied`;
  const appliedUrl = (url: URL) => url.pathname === appliedPath;
  const snapshotUrl = (url: URL) => url.pathname === `/api/sessions/${sessionId}` && url.searchParams.get('displayId') === display.id;
  let releaseApplied!: () => void, appliedRequested!: (revision: number) => void;
  let releaseSnapshot!: () => void, snapshotRequested!: () => void;
  const heldApplied = new Promise<void>(resolve => { releaseApplied = resolve; });
  const appliedCaptured = new Promise<number>(resolve => { appliedRequested = resolve; });
  const heldSnapshot = new Promise<void>(resolve => { releaseSnapshot = resolve; });
  const snapshotCaptured = new Promise<void>(resolve => { snapshotRequested = resolve; });
  let holdApplied = true;
  const interceptApplied = async (route: Route) => {
    if (route.request().method() !== 'POST' || !holdApplied) return route.continue();
    holdApplied = false;
    appliedRequested((route.request().postDataJSON() as { revision: number }).revision);
    await heldApplied;
    await route.continue();
  };
  const interceptSnapshot = async (route: Route) => {
    if (route.request().method() !== 'GET') return route.continue();
    snapshotRequested();
    await heldSnapshot;
    await route.continue();
  };
  await viewer.route(appliedUrl, interceptApplied);
  diagnostics.allowHttp(viewer, appliedPath, 409);
  try {
    await viewer.goto(viewerPath(sessionId, display.id));
    await expect(viewer.locator('.fact-text')).toHaveText('The first view was painted.');
    const staleRevision = await appliedCaptured;
    await viewer.route(snapshotUrl, interceptSnapshot);
    const viewport = viewer.viewportSize()!;
    // A real viewport change starts a refresh, which stays in flight until after the ACK.
    await viewer.setViewportSize({ ...viewport, height: viewport.height - 24 });
    await snapshotCaptured;
    await publishPrepared(page, sessionId, [display.id], fact('The newer view wins the race.'));
    await waitForDisplay(page, sessionId, display.id, item => item.revision > staleRevision);
    await expect(viewer.locator('.fact-text')).toHaveText('The first view was painted.');

    const rejected = viewer.waitForResponse(response => response.url().endsWith(appliedPath) && response.request().method() === 'POST');
    releaseApplied();
    const response = await rejected;
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe('REVISION_CONFLICT');
    await response.finished();
    await viewer.evaluate(() => new Promise<void>(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await expect(viewer.locator('.viewer-status')).toHaveCount(0);

    releaseSnapshot();
    await expect(viewer.locator('.viewer-candidate .fact-text')).toHaveText('The newer view wins the race.');
    await expect(viewer.locator('.viewer-candidate .fact-text')).toBeVisible();
    await waitForDisplay(page, sessionId, display.id, item => item.revision > staleRevision && item.appliedRevision === item.revision);
    await expect(viewer.locator('.viewer-status')).toHaveCount(0);
  } finally {
    releaseApplied(); releaseSnapshot();
    await viewer.unroute(appliedUrl, interceptApplied);
    await viewer.unroute(snapshotUrl, interceptSnapshot);
  }
});
