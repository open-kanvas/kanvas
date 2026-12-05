import { operationRequest } from './requests.js';
import { operationId } from '../../src/server/mcp/operations.js';
import {randomUUID} from 'node:crypto';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {Client as LegacyClient} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport as LegacyTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {afterEach,expect,it} from 'vitest';
import {ACCOUNT_MAPPING} from './operation-fixtures.js';
import {startHarness,type Harness} from '../core/harness.js';
import {validateView} from '../../src/shared/view-schemas.js';
let h!:Harness,client:Client|LegacyClient;
afterEach(async()=>{await client?.close();await h?.close();});
it.each(['modern', 'legacy'])('%s MCP exposes and executes every account/history/topology operation under real authorization', async (era) => {
    h = await startHarness({ mcpProfile: "discovery" });
    const owner = await h.account(), person = await h.account(), s = await owner.session(), d = await owner.display(s.id);
    const token = (await h.runtime.auth.issueToken(owner.user!.id, 'Disposable account checks', ['read', 'publish']));
    const headers = { Authorization: 'Bearer ' + token.value };
    if (era === 'modern') {
        client = new Client({ name: 'account-current', version: '1' });
        await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', h.baseUrl), { requestInit: { headers } }));
    }
    else {
        client = new LegacyClient({ name: 'account-legacy', version: '1' });
        await client.connect(new LegacyTransport(new URL('/mcp', h.baseUrl), { requestInit: { headers } }));
    }
    const seen = new Set<string>();
    const call = async (tool: string, operation: string, args: Record<string, unknown> = {}) => {
        const result = await client.callTool(operationRequest({ name: tool, arguments: { operation, ...args } }));
        expect(result.isError, tool + ' ' + operation).not.toBe(true);
        seen.add(tool + ':' + operation);
        return (result.structuredContent as {
            data: any;
        }).data;
    };
    const catalog = await client.listTools();
    expect(catalog.tools).toHaveLength(4);
    for (const [canonical] of ACCOUNT_MAPPING) {
        const found = await client.callTool({ name: 'kanvas_discover', arguments: { catalog: 'operations', action: 'get', id: operationId(canonical) } });
        expect((found.structuredContent as any).data.entry.operationId).toBe(operationId(canonical));
    }
    const profile = await call("kanvas_operate", "kanvas.profile.read");
    expect((await call("kanvas_operate", "kanvas.profile.update", { expectedRevision: profile.revision, displayName: 'MCP profile' })).user.displayName).toBe('MCP profile');
    let group = await call("kanvas_operate", "kanvas.group.create", { kind: 'team', name: 'MCP team', requestId: randomUUID() });
    expect((await call("kanvas_operate", "kanvas.groups.list")).groups.some((g: any) => g.id === group.id)).toBe(true);
    expect((await call("kanvas_operate", "kanvas.group.read", { groupId: group.id })).name).toBe('MCP team');
    group = await call("kanvas_operate", "kanvas.group.update", { groupId: group.id, expectedRevision: group.revision, defaults: { theme: 'light' }, branding: { palette: ['#225588'] } });
    group = await call("kanvas_share", "kanvas.group.member.set", { groupId: group.id, expectedRevision: group.revision, username: person.user!.username, role: 'member' });
    expect((await call("kanvas_operate", "kanvas.group.access.read", { sessionId: s.id })).grants).toHaveLength(0);
    const grant = await call("kanvas_share", "kanvas.group.access.set", { sessionId: s.id, groupId: group.id, expectedRevision: 0, role: 'viewer' });
    expect((await person.detail(s.id)).session.role).toBe('viewer');
    const context = await call("kanvas_operate", "kanvas.session.context.read", { sessionId: s.id });
    expect((await call("kanvas_operate", "kanvas.session.context.set", { sessionId: s.id, expectedRevision: context.context.revision, teamId: group.id })).effective.theme).toBe('light');
    const activity = await call("kanvas_operate", "kanvas.activity.read", { sessionId: s.id });
    expect(activity.retention).toMatchObject({ days: null, maximumServiceEvents: null, mode: 'indefinite' });
    expect(activity.entries.some((e: any) => e.type === 'session.group-access.changed')).toBe(true);
    const analytics = await call("kanvas_operate", "kanvas.analytics.read", { sessionId: s.id });
    expect(validateView(analytics.chart).template).toBe('chart');
    const topology = await call("kanvas_operate", "kanvas.topology.read", { sessionId: s.id, includeLocation: true, expectedCountries: ['NO'] });
    expect(topology.note).toContain('not a deletion guarantee');
    expect(topology.note).not.toContain('512');
    expect(topology.counts.windows).toBe(0);
    expect(topology.displays[0].id).toBe(d.id);
    for (const template of ['json', 'session-topology', 'presentation']) {
        const result = await call("kanvas_discover", "kanvas.template.get", { template });
        expect(JSON.stringify(result)).toContain(template);
        expect(result.truncated).not.toBe(true);
    }
    const exact = '{"amount":9007199254740993.001,"data":[true,null]}';
    await call("kanvas_operate", "kanvas.publish", { sessionId: s.id, displayIds: [d.id], requestId: randomUUID(), view: { version: 1, template: 'json', data: { json: exact } } });
    await call("kanvas_share", "kanvas.group.access.set", { sessionId: s.id, groupId: group.id, expectedRevision: grant.revision, role: null });
    expect((await person.request('GET', '/api/sessions/' + s.id)).status).toBe(404);
    const archived = await owner.session('Synthetic archive fixture');
    await call("kanvas_delete", "kanvas.archive.create", { sessionId: archived.id, resource: 'session' });
    expect((await call("kanvas_operate", "kanvas.archive.list")).items.some((item: any) => item.targetId === archived.id)).toBe(true);
    await call("kanvas_delete", "kanvas.archive.restore", { sessionId: archived.id, resource: 'session' });
    const disposable=await owner.display(archived.id),target={sessionId:archived.id,resource:'display',targetId:disposable.id};
    for(const tool of ['kanvas_operate','kanvas_share']){
        const denied=await client.callTool({name:tool,arguments:{operationId:'kanvas.archive.delete',arguments:target}});
        expect(denied.isError).toBe(true);expect(JSON.stringify(denied)).toContain('kanvas_delete');
    }
    const activeDelete=await client.callTool({name:'kanvas_delete',arguments:{operationId:'kanvas.archive.delete',arguments:target}});
    expect(activeDelete.isError).toBe(true);expect(JSON.stringify(activeDelete)).toContain('ARCHIVE_FIRST');
    await call('kanvas_delete','kanvas.archive.create',target);
    expect(await call('kanvas_delete','kanvas.archive.delete',target)).toMatchObject({deleted:true});
    expect(ACCOUNT_MAPPING.every(([, tool, operation]) => seen.has(tool + ':' + operation))).toBe(true);
    const forbidden = await client.callTool(operationRequest({
        name: "kanvas_operate",
        arguments: {
            operationId: "kanvas.analytics.read",
            arguments: {
                scope: 'service'
            }
        }
    }));
    expect(forbidden.isError).toBe(true);
    expect(JSON.stringify(forbidden.structuredContent)).toContain('FORBIDDEN');
}, 30000);
