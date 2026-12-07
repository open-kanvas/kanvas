import type {KanvasService} from './domain.js';
import type {AuthPrincipal} from './auth.js';
import {ACCOUNT_OVERVIEW_PAGE_SIZE,mergeOverview} from '../shared/account-overview.js';
import {accountTier} from './usage-limits.js';

/** The most exposed way a session is open to others: public > team > shared > private. One word, no breakdown. */
export type SharingLevel='private'|'shared'|'team'|'public';
export async function sharingLevel(service:KanvasService,session:{id:string;publicAccess?:{enabled:boolean}}):Promise<SharingLevel>{
  if(session.publicAccess?.enabled===true)return 'public';
  if((await service.store.list<{role:string|null}>('session-group-grant',session.id)).some(grant=>grant.role==='viewer'||grant.role==='editor'))return 'team';
  const members=Number((await service.store.query<{n:string}>('SELECT count(*) AS n FROM members WHERE session_id=$1',[session.id])).rows[0]?.n??0);
  if(members>1)return 'shared';
  const now=Date.now(),open=(expiresAt?:string)=>!expiresAt||Date.parse(expiresAt)>now;
  if((await service.store.list<{status:string;expiresAt?:string}>('share',session.id)).some(share=>share.status==='active'&&open(share.expiresAt)))return 'shared';
  if((await service.store.list<{revokedAt?:string;acceptedAt?:string;expiresAt?:string}>('invitation',session.id)).some(invite=>!invite.revokedAt&&!invite.acceptedAt&&open(invite.expiresAt)))return 'shared';
  return 'private';
}

/** Authorized first-view payloads for lazy client miniatures. */
export async function accountOverview(service: KanvasService, p: AuthPrincipal, offset = 0) {
    await service.fullAccount(p);
    const entryIds = new Set((await service.store.list<{
        sessionId: string;
    }>('account-entry')).map(e => e.sessionId));
    const accessible = (await service.sessions(p)).filter(s => !s.endedAt && !entryIds.has(s.id));
    const activity = accessible.length ? (await service.store.query<{
        session_id: string;
        at: string;
    }>(`SELECT session_id,MAX(COALESCE(value::jsonb->>'updatedAt',value::jsonb->>'createdAt',value::jsonb->>'at')) AS at FROM documents WHERE kind IN ('display','interaction','audit-event') AND session_id=ANY($1::text[]) AND value::jsonb->>'archivedAt' IS NULL GROUP BY session_id`, [accessible.map(s => s.id)])).rows : [];
    const dates = new Map(activity.map(r => [r.session_id, r.at]));
    const sessions = accessible.map(s => ({ ...s, lastActivityAt: [s.updatedAt, dates.get(s.id) ?? ''].sort().at(-1)! })).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt) || a.id.localeCompare(b.id));
    // Which connected agent created each session: from the connection, not from what an agent says about itself.
    const creators = await service.agents.creators(p);
    const page = [];
    for (const s of sessions.slice(offset, offset + ACCOUNT_OVERVIEW_PAGE_SIZE)) {
        // Resolve access before reading any retained payload.
        await service.access(p, s.id);
        const displays = (await service.store.list<import('../shared/types.js').DisplayRecord>('display', s.id)).filter(d => !(d as {archivedAt?:string}).archivedAt);
        const rows = await Promise.all(displays.map(async d => {
            const views = (await service.history.frames(d, true)).filter(e => e.view);
            const first = views[0];
            const view = first ? (await service.history.target(d, undefined, first.revision)).entry.view : null;
            return { ...d, firstRevision: first?.revision, viewCount: views.length, preview: view };
        }));
        const viewers = await service.experience.receiving.viewers(s.id), alias = await service.experience.existingAlias(s.id);
        page.push({ ...(alias ? { shortUrl: `${service.publicUrl}/s/${alias.id}` } : {}), id: s.id, name: s.name, sharing: await sharingLevel(service, s), ...(creators.has(s.id) ? { createdBy: creators.get(s.id)!.name } : {}), agentConnections: s.agentConnections, updatedAt: s.updatedAt, lastActivityAt: s.lastActivityAt, role: s.role, workspaceUrl: service.publicUrl+'/session/'+s.id, connectedDeviceCount: new Set(viewers.map(v => v.deviceId ?? v.id)).size, displayCount: rows.length, viewCount: rows.reduce((total, d) => total + d.viewCount, 0), displays: rows.map(d => ({ id: d.id, name: d.name, viewerUrl: service.publicUrl+'/view/'+s.id+'/'+d.id, revision: d.revision, firstRevision:d.firstRevision, width:d.width,height:d.height,config:s.config,preview:d.preview })) });
    }
    const token = p.tokenId ? await service.store.get<{
        sessionIds?: string[];
    }>('token', p.tokenId) : undefined;
    const preferences = await service.experience.defaults(p.userId);
    return { overview: mergeOverview(preferences.overview), theme: preferences.config.theme ?? 'system', homeUrl: service.publicUrl+'/', canCreate: !p.scopedSessionId && !token?.sessionIds && (!p.scopes || p.scopes.includes('publish')), newSession: { tool: "kanvas.session.create" }, tier: await accountTier(service.store, p.userId), startUrl: `${service.publicUrl}/`, sessions: page, total: sessions.length, ...(offset + ACCOUNT_OVERVIEW_PAGE_SIZE < sessions.length ? { nextOffset: offset + ACCOUNT_OVERVIEW_PAGE_SIZE } : {}), selection: 'Recent actual session, display, interaction or audit activity; receiver heartbeats do not reorder sessions. Previews are the first retained view per display, rendered lazily. Open a display or ask your agent to present it. No session is created.' };
}
