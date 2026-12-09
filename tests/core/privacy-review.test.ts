import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { afterEach, expect, it } from 'vitest';
import { mountLegal, LEGAL_DOCUMENT_HASH } from '../../src/server/legal.js';
import { LEGAL_VERSION } from '../../src/shared/legal.js';

const draft = '/legal/2026-12-09-draft/privacy';
let server: Server;
async function start(publicUrl: string) {
  const app = express();
  mountLegal(app, publicUrl);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
}
afterEach(async () => { if (server) await new Promise<void>(resolve => server.close(() => resolve())); });

it('offers the proposal on DEV without replacing either accepted document', async () => {
  const base = await start('https://dev.kanvas.host');
  const response = await fetch(base + draft);
  expect(response.status).toBe(200);
  expect(response.headers.get('x-robots-tag')).toBe('noindex');
  const body = await response.text();
  for (const phrase of ['REVIEW DRAFT — not in effect', 'Version 2026-12-09-draft', '24 months of inactivity', 'within 90 days', 'maximum retention period has not yet been decided', 'logs and diagnostics for 24 months', 'Hetzner Online GmbH', 'Resend (resend.com)', 'under their own policies', 'kanvas@open-kanvas.ai']) expect(body).toContain(phrase);
  expect(LEGAL_VERSION).toBe('2026-10-14');
  expect(LEGAL_DOCUMENT_HASH).toBe('a835303d87b39ffb77ac40a0c18281ddaaf774d8080bc8fc79f150a36b97bc22');
  for (const doc of ['terms', 'privacy']) {
    const current = await fetch(base + '/legal/' + doc), pinned = await fetch(base + '/legal/2026-10-14/' + doc);
    expect(current.status).toBe(200); expect(pinned.status).toBe(200);
    const active = await current.text();
    expect(active).toBe(await pinned.text());
    expect(active).not.toContain('REVIEW DRAFT');
  }
});

it('does not expose the draft on other deployments even with a supplied DEV Host header', async () => {
  const base = await start('https://kanvas.host');
  expect((await fetch(base + draft, { headers: { Host: 'dev.kanvas.host' } })).status).toBe(404);
});
