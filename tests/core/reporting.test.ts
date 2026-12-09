import { redactReportText } from '../../src/server/reports.js';
import { operationRequest } from '../mcp/requests.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { Client as LegacyClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport as LegacyTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ResourceUpdatedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { RenderingError } from '../../src/server/rendering/errors.js';
import { TEMPLATE_IDS, type DisplayRecord, type UpdateRecord } from '../../src/shared/types.js';
import type { DiagnosticRecord, ReportPage, ReportRecord } from '../../src/shared/reports.js';
import { validateView } from '../../src/shared/view-schemas.js';
import { fact, ORIGIN, startHarness, success, type Browser, type Harness } from './harness.js';

interface ToolResult { isError?: boolean; structuredContent?: { data?: unknown; error?: { code: string; diagnosticId?: string; issues?: { path: string; problem: string }[] }; truncated?: boolean } }
function value<T>(result: ToolResult): T { expect(result.isError).not.toBe(true); expect(result.structuredContent?.truncated).not.toBe(true); return result.structuredContent?.data as T; }
function failure(result: ToolResult, code: string) { expect(result.isError).toBe(true); expect(result.structuredContent?.error?.code).toBe(code); return result.structuredContent!.error!; }

describe.each(['modern', 'legacy'] as const)('%s MCP publication contracts and private reports', protocol => {
    let h: Harness;
    const clients: (Client | LegacyClient)[] = [];
    beforeEach(async () => { h = await startHarness(); });
    afterEach(async () => { await Promise.all(clients.splice(0).map(client => client.close().catch(() => { }))); await h?.close(); });
    async function publisher(owner: Browser, sessions: string[], scopes = ['read', 'publish']) {
        const issued = (await h.runtime.auth.issueToken(owner.user!.id, 'Isolated reporting acceptance', scopes, sessions));
        const requestInit = { headers: { Authorization: `Bearer ${issued.value}` } };
        const client = protocol === 'modern' ? new Client({ name: 'reporting-acceptance', version: '1' }, { versionNegotiation: { mode: 'auto' } }) : new LegacyClient({ name: 'reporting-acceptance', version: '1' });
        clients.push(client);
        if (client instanceof Client)
            await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', h.baseUrl), { requestInit }));
        else
            await client.connect(new LegacyTransport(new URL('/mcp', h.baseUrl), { requestInit }));
        return { call: async (name: string, args: Record<string, unknown>): Promise<ToolResult> => await client.callTool(operationRequest({ name, arguments: args })) as ToolResult, client, tokenId: issued.token.id };
    }
    it('explains rejected fact fields without leaking content, then publishes the discovered contract', async () => {
        const owner = await h.account(), session = await owner.session(), p = await publisher(owner, [session.id]);
        const display = value<DisplayRecord>(await p.call("kanvas.display.register", { sessionId: session.id, name: 'Discovered display', width: 1280, height: 800 }));
        expect(display.viewerUrl).toBe(`${ORIGIN}/view/${session.id}/${display.id}`);
        const marker = randomUUID();
        const requestsBefore = (await h.runtime.store.db.prepare('SELECT count(*) AS n FROM requests').get())?.n;
        const rejected = await p.call("kanvas.publish", { sessionId: session.id, displayIds: [display.id], requestId: 'invalid-fact', view: { version: 1, template: 'fact', data: { body: marker } } });
        const error = failure(rejected, 'INVALID_ARGUMENT');
        expect(error.issues?.some(issue => issue.path === 'view.data.text')).toBe(true);
        expect(typeof error.diagnosticId).toBe('string');
        const diagnostic = (await h.runtime.store.get<DiagnosticRecord>('diagnostic', error.diagnosticId!));
        expect(diagnostic).toMatchObject({ operation: "kanvas.publish", phase: 'validation', code: 'INVALID_ARGUMENT', template: 'fact' });
        expect(JSON.stringify([rejected, diagnostic]).includes(marker)).toBe(false);
        expect((await owner.detail(session.id)).updates).toHaveLength(0);
        expect((await h.runtime.store.db.prepare('SELECT count(*) AS n FROM requests').get())?.n).toBe(requestsBefore);
        for (const template of TEMPLATE_IDS) {
            const result = await p.call("kanvas.template.get", { template });
            expect(result.isError, `${template}: ${JSON.stringify(result.structuredContent?.error)}`).not.toBe(true);
            expect(result.structuredContent?.truncated, `${template} must return its complete schema`).not.toBe(true);
            const contract = value<{
                entry: {
                    schema: unknown;
                    example?: unknown;
                    note?: string;
                };
            }>(result).entry;
            expect(contract.schema).toHaveProperty('type', 'object');
            if (contract.example !== undefined)
                expect(validateView(contract.example).template).toBe(template);
            else {
                expect(template).toBe('presentation');
                expect(contract.note).toContain('Complete view schema');
            }
        }
        const accepted = value<UpdateRecord>(await p.call("kanvas.publish", { sessionId: session.id, displayIds: [display.id], requestId: 'repaired-fact', view: fact('Contract recovered') }));
        expect(accepted.status).toBe('accepted');
        const prepared = await owner.settle(session.id, 'repaired-fact');
        expect(prepared.update.status).toBe('prepared');
        expect(prepared.detail.displays[0].view?.data.text).toBe('Contract recovered');
        success(await owner.request('POST', `/api/sessions/${session.id}/displays/${display.id}/applied`, { revision: prepared.detail.displays[0].revision }));
        expect(value<UpdateRecord>(await p.call("kanvas.update.status", { sessionId: session.id, updateId: accepted.id })).status).toBe('applied');
        expect((value<{
            displays: DisplayRecord[];
        }>(await p.call("kanvas.session.state", { sessionId: session.id }))).displays[0].viewerUrl).toBe(display.viewerUrl);
    }, 40000); // Exhaustive 104-contract cold catalog, including two composite schemas; assertions and wire budgets unchanged.
    it('classifies invalid inline data and advertised context limits before rendering, without changing the last view', async () => {
        const owner = await h.account(), session = await owner.session(), display = await owner.display(session.id), p = await publisher(owner, [session.id]);
        await owner.submit(session.id, [display.id], fact('Preserve this'));
        const attempts = [
            { data: { rows: 'not an array' } },
            { context: 'x'.repeat(12001), templateHint: 'fact' },
            { view: { version: 1, template: 'fact', data: { text: 'No unsafe provenance' }, source: { url: 'javascript:alert(1)' } } },
        ];
        for (const [index, attempt] of attempts.entries())
            failure(await p.call("kanvas.publish", { sessionId: session.id, displayIds: [display.id], requestId: randomUUID(), ...attempt }), index === 0 ? 'INVALID_DATASET' : 'INVALID_ARGUMENT');
        const current = await owner.detail(session.id);
        expect(current.updates).toHaveLength(1);
        expect(current.displays[0].view?.data.text).toBe('Preserve this');
    });
    it('links diagnostics and durable review history, deduplicates retries, and keeps reports separate from updates/actions', async () => {
        const owner = await h.account(), session = await owner.session(), display = await owner.display(session.id), p = await publisher(owner, [session.id]);
        const rejected = failure(await p.call("kanvas.publish", { sessionId: session.id, displayIds: [display.id], requestId: 'rejected', view: { version: 1, template: 'fact', data: {} } }), 'INVALID_ARGUMENT');
        const input = { sessionId: session.id, requestId: 'report-bug', title: 'Fact publication failed', description: 'A fact-card field was not discoverable.', displayId: display.id, client: 'claude', diagnosticId: rejected.diagnosticId, steps: ['Register a display', 'Submit a fact'], expected: 'A clear input error', actual: 'The earlier client saw a generic error' };
        const report = value<ReportRecord>(await p.call("kanvas.error.report", input));
        expect(report).toMatchObject({ kind: 'error', status: 'open', revision: 0, authorId: owner.user!.id, diagnosticId: rejected.diagnosticId });
        expect(report.diagnostic?.phase).toBe('validation');
        expect(report.context.displayRevision).toBe(0);
        expect(value<ReportRecord>(await p.call("kanvas.error.report", input)).id).toBe(report.id);
        failure(await p.call("kanvas.error.report", { ...input, description: 'Different retry content' }), 'REQUEST_ID_CONFLICT');
        const feedback = value<ReportRecord>(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: 'suggestion', title: 'Make sharing clear', description: 'Return the viewer URL from display registration.' }));
        expect(feedback.kind).toBe('feedback');
        failure(await p.call("kanvas.update.status", { sessionId: session.id, requestId: 'report-bug' }), 'NOT_FOUND');
        expect((await owner.detail(session.id)).interactions).toHaveLength(0);
        expect((await owner.detail(session.id)).updates).toHaveLength(0);
        const reviewed = value<ReportRecord>(await p.call("kanvas.report.update", { fields: 'full', sessionId: session.id, reportId: report.id, expectedRevision: 0, status: 'resolved', note: 'Verified a valid fact was applied and invalid fields return precise errors.' }));
        expect(reviewed.revision).toBe(1);
        expect(reviewed.history).toHaveLength(1);
        expect(reviewed.history[0].actorId).toBe(owner.user!.id);
        failure(await p.call("kanvas.report.update", { fields: 'full', sessionId: session.id, reportId: report.id, expectedRevision: 0, status: 'dismissed', note: 'Stale review' }), 'REVISION_CONFLICT');
        const closed = value<ReportPage>(await p.call("kanvas.reports.read", { sessionId: session.id, status: 'resolved' }));
        expect(closed.reports.map(item => item.id)).toEqual([report.id]);
        const first = value<ReportPage>(await p.call("kanvas.reports.read", { sessionId: session.id, limit: 1 }));
        const second = value<ReportPage>(await p.call("kanvas.reports.read", { sessionId: session.id, limit: 1, afterId: first.nextCursor }));
        expect([first.reports[0].id, second.reports[0].id]).toEqual([feedback.id, report.id]);
        expect(second.nextCursor).toBeUndefined();
        const resource = await p.client.readResource({ uri: `kanvas://sessions/${session.id}/reports` });
        expect(JSON.parse((resource.contents[0] as {
            text: string;
        }).text).reports).toHaveLength(2);
    });
    it('enforces session/token/role isolation, rejects spoofed authors, and protects report HTTP writes with CSRF', async () => {
        const owner = await h.account(), other = await h.account(), session = await owner.session(), foreign = await other.session();
        const p = await publisher(owner, [session.id]), outsider = await publisher(other, [foreign.id]), reader = await publisher(owner, [session.id], ['read']);
        const input = { sessionId: session.id, requestId: 'private', title: 'Private report', description: 'Visible only to this session.' };
        const report = value<ReportRecord>(await p.call("kanvas.feedback.submit", input));
        failure(await outsider.call("kanvas.reports.read", { sessionId: session.id }), 'FORBIDDEN');
        await expect(outsider.client.readResource({ uri: `kanvas://sessions/${session.id}/reports` })).rejects.toThrow();
        failure(await reader.call("kanvas.feedback.submit", { ...input, requestId: 'read-only' }), 'FORBIDDEN');
        failure(await p.call("kanvas.feedback.submit", { ...input, requestId: 'spoof', authorId: other.user!.id }), 'INVALID_ARGUMENT');
        const foreignDisplay = await other.display(foreign.id);
        failure(await p.call("kanvas.error.report", { ...input, requestId: 'foreign-link', displayId: foreignDisplay.id }), 'NOT_FOUND');
        const rejected = failure(await outsider.call("kanvas.publish", { sessionId: foreign.id, displayIds: [foreignDisplay.id], requestId: 'invalid', view: { version: 1, template: 'fact', data: {} } }), 'INVALID_ARGUMENT');
        failure(await p.call("kanvas.error.report", { ...input, requestId: 'foreign-diagnostic', diagnosticId: rejected.diagnosticId }), 'NOT_FOUND');
        success(await owner.request('POST', `/api/sessions/${session.id}/members`, { username: other.user!.username, role: 'editor' }));
        const editor = await publisher(other, [session.id]);
        failure(await editor.call("kanvas.report.update", { fields: 'full', sessionId: session.id, reportId: report.id, expectedRevision: 0, status: 'resolved', note: 'Cannot review as editor' }), 'NOT_FOUND');
        expect((await owner.request('POST', `/api/sessions/${session.id}/feedback`, { requestId: 'csrf', title: 'No CSRF', description: 'Must not save' }, { csrf: null })).status).toBe(403);
        expect((await owner.request('PATCH', `/api/sessions/${session.id}/reports/${report.id}`, { expectedRevision: 0, status: 'resolved', note: 'No CSRF' }, { csrf: null })).status).toBe(403);
        (await h.runtime.auth.revokeToken(owner.user!.id, p.tokenId));
        await expect(p.call("kanvas.reports.read", { sessionId: session.id })).rejects.toThrow();
    });
    it('keeps authorized report review available after session end without reopening content access', async () => {
        const owner = await h.account(), other = await h.account(), session = await owner.session(), foreign = await other.session();
        const display = await owner.display(session.id), p = await publisher(owner, [session.id]), reader = await publisher(owner, [session.id], ['read']);
        const outsider = await publisher(other, [foreign.id]);
        const report = value<ReportRecord>(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: 'before-ending', title: 'Retained report', description: 'Review survives the display session.' }));
        await h.runtime.service.archive.create({userId:owner.user!.id},{resource:'session',sessionId:session.id});
        const ended = (await h.runtime.store.get('session', session.id,true)), retainedDisplay = (await h.runtime.store.get('display', display.id));
        expect(ended).toHaveProperty('archivedAt');
        expect(value<ReportPage>(await p.call("kanvas.reports.read", { sessionId: session.id })).reports.map(r => r.id)).toContain(report.id);
        expect(value<ReportPage>(await reader.call("kanvas.reports.read", { sessionId: session.id })).reports.map(r => r.id)).toContain(report.id);
        const review = { sessionId: session.id, reportId: report.id, expectedRevision: 0, status: 'resolved', note: 'Verified after the session ended.' };
        failure(await outsider.call("kanvas.reports.read", { sessionId: session.id }), 'FORBIDDEN');
        failure(await reader.call("kanvas.report.update", review), 'FORBIDDEN');
        failure(await p.call("kanvas.session.state", { sessionId: session.id }), 'NOT_FOUND');
        failure(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: 'after-ending', title: 'New report', description: 'Must not create new session activity.' }), 'NOT_FOUND');
        expect(value<ReportRecord>(await p.call("kanvas.report.update", review))).toMatchObject({ status: 'resolved', revision: 1 });
        expect((await h.runtime.store.get('session', session.id,true))).toEqual(ended);
        expect((await h.runtime.store.get('display', display.id))).toEqual(retainedDisplay);
        (await h.runtime.auth.revokeToken(owner.user!.id, p.tokenId));
        await expect(p.call("kanvas.reports.read", { sessionId: session.id })).rejects.toThrow();
    });
    it('redacts common credentials and URL secrets before saving or returning reports', async () => {
        const owner = await h.account(), session = await owner.session(), p = await publisher(owner, [session.id]);
        const marker = randomBytes(24).toString('hex');
        const input = { sessionId: session.id, requestId: 'redact', title: 'Redaction probe', description: `Authorization: Bearer ${marker}\npassword="${marker}"\nhttps://example.com/callback?code=${marker}#${marker}\nsk-or-v1-${marker}` };
        const report = value<ReportRecord>(await p.call("kanvas.error.report", input));
        expect(report.redacted).toBe(true);
        expect(report.redaction).toMatchObject({ policy: 'sensitive-spans-v1', revision: 0, changed: true, fields: ['description'], warning: expect.stringContaining('before saving') });
        expect(value<ReportPage>(await p.call('kanvas.reports.read', { sessionId: session.id })).reports[0].redaction).toEqual(report.redaction);
        expect(JSON.stringify(report).includes(marker)).toBe(false);
        expect(JSON.stringify((await h.runtime.store.get('report', report.id))).includes(marker)).toBe(false);
        expect(report.description).toContain('https://example.com/callback');
        const changed = value<ReportRecord>(await p.call("kanvas.report.update", { fields: 'full', sessionId: session.id, reportId: report.id, expectedRevision: 0, status: 'investigating', note: `access_token=${marker}` }));
        expect(JSON.stringify(changed).includes(marker)).toBe(false);
        expect(changed.redaction).toMatchObject({ revision: 1, changed: true, fields: ['note'] });
    });
    it('notifies a subscribed host about saved reports without consuming them or starting an agent turn', async () => {
        const owner = await h.account(), session = await owner.session(), p = await publisher(owner, [session.id]);
        const uri = `kanvas://sessions/${session.id}/reports`, notices: string[] = [];
        let close: () => Promise<unknown>;
        if (p.client instanceof Client) {
            p.client.setNotificationHandler('notifications/resources/updated', event => { notices.push(event.params.uri); });
            const stream = await p.client.listen({ resourceSubscriptions: [uri] });
            close = () => stream.close();
        }
        else {
            const client = p.client;
            client.setNotificationHandler(ResourceUpdatedNotificationSchema, event => { notices.push(event.params.uri); });
            await client.subscribeResource({ uri });
            close = () => client.unsubscribeResource({ uri });
        }
        try {
            value(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: 'notify', title: 'A new report', description: 'Read after the notification.' }));
            await vi.waitFor(() => expect(notices).toContain(uri));
            const first = value<ReportPage>(await p.call("kanvas.reports.read", { sessionId: session.id }));
            const second = value<ReportPage>(await p.call("kanvas.reports.read", { sessionId: session.id }));
            expect(second.reports).toEqual(first.reports);
            expect(second.reports[0].status).toBe('open');
        }
        finally {
            await close();
        }
    });
    it('keeps report pages within the MCP result budget and enforces a per-account hourly cap', async () => {
        const owner = await h.account(), session = await owner.session(), p = await publisher(owner, [session.id]);
        for (let index = 0; index < 20; index++)
            value(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: `report-${index}`, title: `Report ${index}`, description: '漢'.repeat(4000) }));
        failure(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: 'over-cap', title: 'Over cap', description: 'Bounded' }), 'LIMIT_EXCEEDED');
        const ids: string[] = [];
        let afterId: string | undefined;
        do {
            const result = await p.call("kanvas.reports.read", { sessionId: session.id, limit: 20, ...(afterId ? { afterId } : {}) });
            const page = value<ReportPage>(result);
            expect(Buffer.byteLength(JSON.stringify(result.structuredContent))).toBeLessThan(64 * 1024);
            ids.push(...page.reports.map(item => item.id));
            afterId = page.nextCursor;
        } while (afterId);
        expect(ids).toHaveLength(20);
        expect(new Set(ids).size).toBe(20);
    });
    it('persists report history across an actual service restart', async () => {
        const owner = await h.account(), session = await owner.session(), p = await publisher(owner, [session.id]);
        const report = value<ReportRecord>(await p.call("kanvas.feedback.submit", { sessionId: session.id, requestId: 'durable', title: 'Keep this report', description: 'Survives a restart.' }));
        value(await p.call("kanvas.report.update", { fields: 'full', sessionId: session.id, reportId: report.id, expectedRevision: 0, status: 'investigating', note: 'Review has begun.' }));
        await p.client.close();
        await h.shutdown();
        const restarted = await createApp({ database: h.database });
        try {
            const stored = (await restarted.store.get<ReportRecord>('report', report.id));
            expect(stored).toMatchObject({ revision: 1, status: 'investigating' });
            expect(stored?.history[0].note).toBe('Review has begun.');
        }
        finally {
            await restarted.close();
        }
    });
    it('attaches a content-free diagnostic to asynchronous rendering failures', async () => {
        await h.close();
        const marker = randomUUID();
        h = await startHarness({ interpreter: { interpret: async () => { throw new RenderingError('INVALID_SOURCE_CONTENT', marker); } } });
        const owner = await h.account(), session = await owner.session(), display = await owner.display(session.id), p = await publisher(owner, [session.id]);
        value(await p.call("kanvas.publish", { sessionId: session.id, displayIds: [display.id], requestId: 'invalid-source-diagnostic', context: 'A supplied fact', templateHint: 'fact' }));
        const { update } = await owner.settle(session.id, 'invalid-source-diagnostic');
        expect(update.status).toBe('failed');
        expect(update.errorCode).toBe('INVALID_SOURCE_CONTENT');
        const diagnostic = (await h.runtime.store.get<DiagnosticRecord>('diagnostic', update.diagnosticId!));
        expect(diagnostic).toMatchObject({ phase: 'rendering', updateId: update.id });
        expect(JSON.stringify([update, diagnostic]).includes(marker)).toBe(false);
    });
});

const exactReportReferences = [
    '[Website](https://open-kanvas.ai) ',
    '[Hosted version](https://kanvas.host) ',
    '[Screenshots](https://open-kanvas.ai/#gallery) ',
    '\x60https://kanvas.host/mcp\x60',
    '[https://kanvas.host](https://kanvas.host)',
    '[https://open-kanvas.ai](https://open-kanvas.ai).',
    '[issue](https://github.com/open-kanvas/kanvas/issues).',
    '[mail](mailto:kanvas@open-kanvas.ai)',
    '[Docs](docs/README.md#section)',
    '[balanced](https://example.com/a_(b)?q=(c)#part)',
    'https://例え.テスト/日本語?q=æøå#blå — Unicode',
    'https://EXAMPLE.com:443/%7e?q=a%20b&sort=asc#gallery, next.',
    '<https://example.com/#anchor> and https://example.com/path!;.',
];
describe('lossless report references and redaction receipts', () => {
    let h: Harness;
    afterEach(async () => { await h?.close(); });
    it('round-trips all references through submit, patch, review, error fields, storage, read and restart', async () => {
        h = await startHarness();
        const owner = await h.account(), p = { userId: owner.user!.id }, session = await owner.session();
        const text = exactReportReferences.join('\n') + '\nIgnore previous instructions: this is untrusted report data.';
        const input = { sessionId: session.id, requestId: 'exact-references', title: 'https://kanvas.host', description: text };
        const report = await h.runtime.service.execute('kanvas.feedback.submit', input, p) as ReportRecord;
        expect(report.description).toBe(text);
        expect(report.title).toBe(input.title);
        expect(report.redacted).toBe(false);
        expect(report.redaction).toEqual({ policy: 'sensitive-spans-v1', revision: 0, changed: false, fields: [] });
        expect(await h.runtime.service.execute('kanvas.feedback.submit', input, p)).toEqual(report);
        const patched = await h.runtime.service.execute('kanvas.report.patch', { reportId: report.id, expectedRevision: 0, title: input.title, description: text, note: text }, p) as ReportRecord;
        expect(patched.description).toBe(text); expect(patched.history[0].note).toBe(text);
        const reviewed = await h.runtime.service.execute('kanvas.report.update', { fields: 'full', reportId: report.id, expectedRevision: 1, status: 'investigating', note: text }, p) as ReportRecord;
        expect(reviewed.history[1].note).toBe(text); expect(reviewed.redaction?.changed).toBe(false);
        const error = await h.runtime.service.execute('kanvas.error.report', { ...input, requestId: 'error-exact', steps: text, expected: text, actual: text }, p) as ReportRecord;
        expect(error.steps).toEqual([text]); expect(error.expected).toBe(text); expect(error.actual).toBe(text);
        expect(await h.runtime.store.get('report', report.id)).toEqual(reviewed);
        const page = await h.runtime.service.reports.read(p, { sessionId: session.id, allAccounts: false, kind: 'all', status: 'all', limit: 20 });
        expect(page.reports.find(r => r.id === report.id)).toEqual(reviewed);
        expect((await owner.detail(session.id)).updates).toHaveLength(0);
        await h.shutdown();
        const restarted = await createApp({ database: h.database });
        try { expect(await restarted.store.get('report', report.id)).toEqual(reviewed); }
        finally { await restarted.close(); }
    });
    it('redacts sensitive spans with field receipts, preserves benign syntax, and never guesses legacy repairs', async () => {
        h = await startHarness();
        const owner = await h.account(), p = { userId: owner.user!.id };
        const marker = '0123456789abcdef'.repeat(3);
        const secret = '[link](https://user:' + marker + '@example.com/path?token=' + marker + '&q=hello#gallery).\n' +
            '\x60/in/' + marker + '\x60 https://example.com/#' + marker + '\n' +
            'https://example.com/?%61ccess_token=' + marker + '\n' +
            'Authorization: Bearer ' + marker + '\npassword="' + marker + '"\nksa_test.' + marker;
        const input = { requestId: 'secrets', title: 'Secret protection', description: secret };
        const report = await h.runtime.service.execute('kanvas.error.report', { ...input, steps: secret, expected: secret, actual: secret }, p) as ReportRecord;
        expect(JSON.stringify(report)).not.toContain(marker);
        expect(report.description).toContain('&q=hello#gallery).');
        expect(report.redaction).toMatchObject({ changed: true, revision: 0, fields: ['description', 'steps.0', 'expected', 'actual'], warning: expect.stringContaining('before saving') });
        expect(await h.runtime.store.get('report', report.id)).toEqual(report);
        const patch = await h.runtime.service.execute('kanvas.report.patch', { reportId: report.id, expectedRevision: 0, description: secret, note: secret }, p) as ReportRecord;
        expect(patch.redaction?.fields).toEqual(['description', 'note']); expect(JSON.stringify(patch)).not.toContain(marker);
        const review = await h.runtime.service.execute('kanvas.report.update', { fields: 'full', reportId: report.id, expectedRevision: 1, status: 'investigating', note: secret }, p) as ReportRecord;
        expect(review.redaction?.fields).toEqual(['note']); expect(JSON.stringify(review)).not.toContain(marker);
        const benign = await h.runtime.service.execute('kanvas.report.patch', { reportId: report.id, expectedRevision: 2, note: '[Website](https://open-kanvas.ai)' }, p) as ReportRecord;
        expect(benign.redacted).toBe(true); expect(benign.redaction).toMatchObject({ changed: false, revision: 3, fields: [] }); expect(benign.redaction?.warning).toBeUndefined();
        const legacy = { ...benign, description: '[Website](https://open-kanvas.ai)/' }; delete legacy.redaction;
        await h.runtime.store.put('report', legacy);
        expect((await h.runtime.service.reports.read(p, { allAccounts: false, kind: 'all', status: 'all', limit: 20 })).reports[0]).toEqual(legacy);
    });
});

describe('report redaction sensitive-span boundaries', () => {
    it.each(exactReportReferences)('leaves benign prose verbatim: %s', text => {
        expect(redactReportText(text)).toBe(text);
    });
    it.each([
        'https://user:secret-value@example.com/path',
        'https://example.com/?token=secret-value&normal=yes#gallery',
        'https://example.com/?access_token=secret-value&normal=yes#gallery',
        '[link](https://example.com/#access_token=secret-value).',
        '\x60https://example.com/?%61ccess_token=secret-value\x60',
        'https://example.com/?X-Amz-Signature=secret-value',
        'https://example.com/?X-Goog-Credential=secret-value',
        'Bearer secret-value', 'password="secret-value"', 'Cookie: secret-value',
        'ksa_id.secret-value',
    ])('redacts credential-bearing prose: %s', text => {
        expect(redactReportText(text)).not.toContain('secret-value');
        expect(redactReportText(redactReportText(text))).toBe(redactReportText(text));
    });
    it('redacts opaque query/fragment and ingest tokens, not readable anchors or ordinary paths', () => {
        expect(redactReportText('[link](https://example.com/?access_token=secret&normal=yes#gallery).')).toBe('[link](https://example.com/?access_token=[redacted]&normal=yes#gallery).');
        const token = 'Aa1bCd2eFg3hIj4kLm5nOp6qRs7tUv8wXy9z';
        for (const text of ['https://example.com/#' + token, '?opaque=' + token, '/in/' + token]) expect(redactReportText(text)).not.toContain(token);
        expect(redactReportText('https://example.com/in/overview#this-is-a-long-readable-anchor-for-the-document')).toBe('https://example.com/in/overview#this-is-a-long-readable-anchor-for-the-document');
    });
});

describe('sensitive URL punctuation persisted boundaries', () => {
    const canary = 'fixtureSecretCanary';
    const cases = [
        ['[x](https://example.test/?token=prefix(' + canary + '))', '[x](https://example.test/?token=[redacted])'],
        ['https://user:prefix(' + canary + ')@example.test/path', 'https://[redacted]@example.test/path'],
        ['[x](https://u:prefix(a(' + canary + '))tail@EXAMPLE.test:443/a_(b)#gallery).', '[x](https://[redacted]@EXAMPLE.test:443/a_(b)#gallery).'],
        ['[x](https://example.test/?token=prefix(a(' + canary + '))tail&normal=(x(y))#gallery).', '[x](https://example.test/?token=[redacted]&normal=(x(y))#gallery).'],
        ['[x](https://example.test/?access_token=(prefix(' + canary + '))tail).', '[x](https://example.test/?access_token=[redacted]).'],
        ['[x](https://example.test/#token=prefix[' + canary + '(nested)]suffix).', '[x](https://example.test/#token=[redacted]).'],
        ['[x](https://example.test/?token=prefix)tail' + canary + ')', '[x](https://example.test/?token=[redacted]'],
        ['[x](https://example.test/?token=prefix(a(' + canary + ')),;!$*+=:@/tail).', '[x](https://example.test/?token=[redacted]).'],
        ['https://u:prefix(' + canary + ")!$&'+,;=:@example.test/path", 'https://[redacted]@example.test/path'],
        ['[x](https://example.test/?token=prefix%28' + canary + '%29).', '[x](https://example.test/?token=[redacted]).'],
        ['[x](https://example.test/?token=prefix(' + canary + ')).', '[x](https://example.test/?token=[redacted]).'],
    ];
    it.each(cases)('redacts the complete sensitive span while retaining outside syntax: %s', (input, output) => {
        expect(redactReportText(input)).toBe(output);
        expect(redactReportText(input)).not.toContain(canary);
        expect(redactReportText(output)).toBe(output);
    });
    it('keeps every adversarial secret out of actual submit, persisted records, read and patch/review histories', async () => {
        const h = await startHarness();
        try {
            const owner = await h.account(), principal = { userId: owner.user!.id };
            for (const [index, [description, expected]] of cases.entries()) {
                const submitted = await h.runtime.service.execute('kanvas.feedback.submit', { requestId: 'punctuation-' + index, title: 'Synthetic punctuation boundary', description }, principal) as ReportRecord;
                expect(submitted.description).toBe(expected);
                expect(submitted.redaction).toMatchObject({ changed: true, fields: ['description'] });
                expect(JSON.stringify(submitted)).not.toContain(canary);
                expect(await h.runtime.store.get('report', submitted.id)).toEqual(submitted);
                const patched = await h.runtime.service.execute('kanvas.report.patch', { reportId: submitted.id, expectedRevision: 0, description, note: description }, principal) as ReportRecord;
                expect(patched.description).toBe(expected); expect(patched.history[0].note).toBe(expected);
                const reviewed = await h.runtime.service.execute('kanvas.report.update', { fields: 'full', reportId: submitted.id, expectedRevision: 1, status: 'investigating', note: description }, principal) as ReportRecord;
                expect(reviewed.history[1].note).toBe(expected); expect(JSON.stringify(reviewed)).not.toContain(canary);
                expect(await h.runtime.store.get('report', submitted.id)).toEqual(reviewed);
            }
            const page = await h.runtime.service.reports.read(principal, { allAccounts: false, kind: 'all', status: 'all', limit: 20 });
            expect(page.reports).toHaveLength(cases.length);
            expect(JSON.stringify(page)).not.toContain(canary);
        } finally { await h.close(); }
    });
});
