import type {AgentConnection} from '../shared/agent-context.js';
import {assertExpectedRevision} from './revisions.js';
import type {Role,SessionRecord,DisplayRecord,UpdateRecord} from '../shared/types.js';
import {TEMPLATE_IDS} from '../shared/types.js';
import type {DiagnosticRecord,FeedbackInput,ErrorReportInput,ReportRecord,ReportPage,ReportsReadInput,ReportUpdateInput,ReportPatchInput,ReportSummary,ReportReceipt,ReportsUpdateInput} from '../shared/reports.js';
import {REPORT_CREATE_BYTES,REPORT_RECORD_BYTES,reportsUpdateSchema} from '../shared/reports.js';
import {InputError} from './input-errors.js';
import {type AuthPrincipal,hash} from './auth.js';
import {AppError,id,now,required,Store} from './store.js';
import {safeError} from './mcp/results.js';
import {currentToolContext} from './mcp/call-context.js';
import {canonicalForOperation} from './mcp/discovery.js';
import {operationEntry,publicReference} from './mcp/operations.js';
interface Access {
    session(principal: AuthPrincipal, sessionId: string, role: Role, write: boolean, reviewExisting?: boolean): Promise<Awaited<SessionRecord>>;
    display(principal: AuthPrincipal, sessionId: string, displayId: string): Promise<Awaited<DisplayRecord>>;
    account(principal: AuthPrincipal, write: boolean): Promise<Awaited<void>>;
    serviceAdmin(principal: AuthPrincipal): Promise<Awaited<boolean>>;
    changed(sessionId: string): void;
}
const identity = (p: AuthPrincipal) => p.tokenId ? `token:${p.tokenId}` : `user:${p.userId}`;
const canonical = (value: unknown): string => JSON.stringify(value, (_key, child: unknown) => child && typeof child === 'object' && !Array.isArray(child) ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child);
/** Keep only unbalanced closing Markdown delimiters outside a sensitive value.
 * Balanced/nested punctuation is legal URL data and must be removed with the
 * secret, including any following suffix. No benign URL is parsed or rewritten. */
function redactSensitiveValue(value: string): string {
    const stack: string[] = [];
    let boundary = value.length;
    for (let index = 0; index < value.length; index++) {
        const char = value[index];
        if (char === '(' || char === '[') stack.push(char);
        else if (char === ')' || char === ']') {
            const opener = char === ')' ? '(' : '[';
            if (stack.at(-1) === opener) stack.pop();
            else if (boundary === value.length) boundary = index;
        }
    }
    // Only formatting closers and sentence punctuation may survive. An
    // unmatched closer followed by arbitrary text is ambiguous: redact it all.
    const suffix = value.slice(boundary);
    return '[redacted]' + (/^[)\].,;!?]*$/.test(suffix) ? suffix : '');
}
/** Best-effort secret removal, not permission to include raw private logs.
 * Match sensitive spans only; never parse/re-serialize a benign URL. */
export function redactReportText(value: string): string {
    return value
        .replace(/(\/\/)(?!\[redacted\]@)[^\s/<>"\x60?#]+@/g, '$1[redacted]@')
        .replace(/(\/in\/)[A-Za-z0-9_%.-]{32,}/gi, '$1[redacted]')
        .replace(/\bksa_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
        .replace(/\bBearer\s+[^\s"'<>\x60\[\]()]+/gi, 'Bearer [redacted]')
        .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, '[redacted]')
        .replace(/([?&#][^\s=&#<>"'\x60\[\]()]+=|#)([A-Za-z0-9_-]{32,})(?=[\s&#<>"'\x60\[\]().,;!?]|$)/g, (match, prefix: string, token: string) =>
            /^(?:[A-Fa-f0-9]{32,}|(?=[A-Za-z0-9_-]*[A-Z])(?=[A-Za-z0-9_-]*[a-z])(?=[A-Za-z0-9_-]*[0-9])[A-Za-z0-9_-]{32,})$/.test(token) ? prefix + '[redacted]' : match)
        .replace(/#eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '#[redacted]')
        .replace(/([?&#])([^\s=&#<>"'\x60\[\]()]+)=([^\s&#<>"\x60]+)/g, (match, separator: string, key: string, value: string) => {
            let decoded: string;
            try { decoded = decodeURIComponent(key); } catch { return match; }
            return /^(?:token|key|secret|code|signature|sig|auth|authorization|password|client_secret|access_token|refresh_token|api[_-]?key|invite|proof|credential|x-amz-(?:signature|credential|security-token)|x-goog-(?:signature|credential))$/i.test(decoded)
                ? separator + key + '=' + redactSensitiveValue(value) : match;
        })
        .replace(/((?:["']?)(?:authorization|cookie|set-cookie|password|client_secret|access_token|refresh_token|api[_-]?key)(?:["']?)\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}<>\x60\[\]()&#]+)/gi, '$1[redacted]');
}

/** Last-write receipt is separate from the historical, sticky redacted flag. */
function redactionReceipt(revision: number, fields: string[]): NonNullable<ReportRecord['redaction']> {
    return { policy: 'sensitive-spans-v1', revision, changed: fields.length > 0, fields: [...new Set(fields)],
        ...(fields.length ? { warning: 'Sensitive credential or private-capability text was replaced with [redacted] before saving. Review the stored text; removed values cannot be recovered.' } : {}) };
}
/** Session-private reports remain reviewable across restarts, never auto-executed. */
export class SessionReports {
    constructor(private readonly store: Store, private readonly access: Access) { }
    /** Bounded, content-free recovery for clients that hide isError text. This
     * does not expose report prose, request values or diagnostics to guest screens. */
    async recentDiagnostics(principal: AuthPrincipal, sessionId: string) {
        (await this.access.session(principal, sessionId, 'viewer', false));
        if (principal.scopedSessionId)
            return [];
        const rows = (await this.store.db.prepare("SELECT value FROM documents WHERE kind='diagnostic' AND session_id=? ORDER BY rowid DESC LIMIT 10").all(sessionId));
        return rows.map(row => {
            const record = JSON.parse(String(row.value)) as DiagnosticRecord;
            const historicalOrigin = record.publicTool && record.publicOperation ? operationEntry(record.publicTool, record.publicOperation)?.canonical : undefined;
            const currentOrigin = record.publicTool === 'kanvas_operate' && record.publicOperation ? canonicalForOperation(record.publicOperation) : historicalOrigin;
            // Read old persisted diagnostic provenance without reinstating callable aliases.
            const storedOperation = record.operation.replace(/^kanvas_/, 'kanvas.').replaceAll('_', '.');
            const reference = publicReference(currentOrigin ?? storedOperation);
            // Recovery routes name the current interface; persisted provenance remains untouched.
            const savedOrigin = reference;
            return { diagnosticId: record.id, createdAt: record.createdAt, code: record.code, phase: record.phase,
                ...(savedOrigin ?? {}),
                ...(record.issues?.length ? { issues: record.issues } : {}) };
        });
    }
    async diagnostic(operation: string, args: Record<string, unknown>, principal: AuthPrincipal, error: unknown, phase?: DiagnosticRecord['phase'], updateId?: string): Promise<Awaited<string | undefined>> {
        return this.store.atomic(async () => {
            const sessionId = args.sessionId;
            if (typeof sessionId !== 'string' || sessionId.length > 128)
                return;
            try {
                (await this.access.session(principal, sessionId, 'viewer', false));
                const failure = safeError(error);
                const context = currentToolContext();
                // The external invocation and the failing internal handler need not be
                // identical: presentation cues, camera controls and guest QR publication
                // all delegate to submit. Retain both identities without changing args,
                // request digests or the canonical diagnostic operation.
                const origin = context && (context.tool === 'kanvas_operate' ? canonicalForOperation(context.operation) : operationEntry(context.tool, context.operation)?.canonical);
                const hasOrigin = context && origin === context.canonicalName;
                const record: DiagnosticRecord = {
                    id: id(), sessionId, operation, code: failure.code,
                    ...(hasOrigin ? { publicTool: context.tool, publicOperation: context.operation } : {}),
                    phase: phase ?? (failure.code === 'INVALID_ARGUMENT' ? 'validation' : 'execution'), createdAt: now(),
                    ...(failure.issues?.length ? { issues: failure.issues } : {}),
                };
                const view = args.view;
                const template = view && typeof view === 'object' && 'template' in view ? view.template : args.templateHint;
                if (TEMPLATE_IDS.includes(template as never))
                    record.template = String(template);
                if (updateId && (await this.store.get<UpdateRecord>('update', updateId))?.sessionId === sessionId)
                    record.updateId = updateId;
                (await this.store.transaction(async () => {
                    (await this.store.put('diagnostic', record));
                }));
                return record.id;
            }
            catch {
                return;
            } // Diagnostics never replace the original failure or grant access.
        });
    }
    async submit(principal: AuthPrincipal, kind: ReportRecord['kind'], input: FeedbackInput | ErrorReportInput): Promise<Awaited<ReportRecord>> {
        return this.store.atomic(async () => {
            const session = input.sessionId ? (await this.access.session(principal, required(input.sessionId), 'viewer', true)) : undefined;
            if (!session)
                (await this.access.account(principal, true));
            const bucket = session?.id ?? `report-account:${principal.userId}`;
            const where = session ? "session_id=?" : "(value::jsonb->>'authorId')=?";
            const params = session ? [session.id] : [principal.userId];
            const digest = hash(canonical({ kind, input }));
            const previous = (await this.store.db.prepare('SELECT digest,result_id,kind FROM requests WHERE session_id=? AND principal=? AND request_id=?').get(bucket, identity(principal), input.requestId));
            if (previous) {
                if (previous.kind !== 'report' || previous.digest !== digest)
                    throw new AppError('REQUEST_ID_CONFLICT', 'This request ID has already been used with different content.', 409);
                return required((await this.store.get<ReportRecord>('report', String(previous.result_id))));
            }
            const count = (await this.store.db.prepare(`SELECT count(*) AS total FROM documents WHERE kind='report' AND ${where}`).get(...params));
            if (Number(count?.total) >= 1000)
                throw new AppError('LIMIT_REACHED', 'This session has reached its report limit.', 429);
            const recent = (await this.store.db.prepare(`SELECT count(*) AS total FROM documents WHERE kind='report' AND ${where} AND (value::jsonb->>'authorId')=? AND (value::jsonb->>'createdAt')>?`).get(...params, principal.userId, new Date(Date.now() - 3600000).toISOString()));
            if (Number(recent?.total) >= 20)
                throw new AppError('RATE_LIMIT', 'This account has reached the hourly report limit for this session.', 429);
            const context: ReportRecord['context'] = session ? { configRevision: session.configRevision } : {};
            if (input.displayId) {
                const display = (await this.access.display(principal, required(input.sessionId), input.displayId));
                context.displayRevision = display.revision;
                if (display.view)
                    context.template = display.view.template;
            }
            if (input.updateId) {
                const update = required((await this.store.get<UpdateRecord>('update', input.updateId)));
                if (update.sessionId !== input.sessionId)
                    throw new AppError('NOT_FOUND', 'This update is unavailable.', 404);
                if (input.displayId && !update.displayIds.includes(input.displayId))
                    throw new AppError('INVALID_ARGUMENT', 'The update does not target that display.');
                context.updateStatus = update.status;
            }
            const diagnosticId = 'diagnosticId' in input ? input.diagnosticId : undefined;
            let diagnostic: DiagnosticRecord | undefined;
            if (diagnosticId) {
                diagnostic = required((await this.store.get<DiagnosticRecord>('diagnostic', diagnosticId)));
                if (diagnostic.sessionId !== input.sessionId)
                    throw new AppError('NOT_FOUND', 'This diagnostic is unavailable.', 404);
            }
            const redactedFields: string[] = [];
            const clean = (text: string, field: string): string => { const result = redactReportText(text); if (result !== text) redactedFields.push(field); return result; };
            const ctx = currentToolContext(), connectionKey = hash(`${principal.userId}:${input.sessionId}:${ctx?.connectionId ?? principal.agentId ?? principal.tokenId ?? 'direct'}`), saved = input.sessionId ? await this.store.get<AgentConnection>('agent-connection', connectionKey) : undefined;
            const selfReported = Object.fromEntries(Object.entries({ ...saved?.selfReported, ...input.clientDetails }).map(([k, v]) => [k, clean(v, 'clientDetails.' + k)])), inferred = ctx?.inferred ?? saved?.inferred;
            const record: ReportRecord = {
                ...(input.clientDetails ? { clientDetails: selfReported } : {}), clientContext: { selfReported, inferred, verified: false, conflicts: selfReported.agent && inferred?.clientName && selfReported.agent.toLowerCase() !== inferred.clientName.toLowerCase() ? ['Self-reported agent differs from MCP client name.'] : [] },
                id: id(), accountId: principal.userId, ...(session ? { sessionId: session.id } : {}), kind, status: 'open', revision: 0,
                title: clean(input.title, 'title'), description: clean(input.description, 'description'), authorId: principal.userId,
                ...(principal.agentId ? { agentId: principal.agentId } : {}), ...(input.client ? { client: input.client } : {}),
                ...(input.displayId ? { displayId: input.displayId } : {}), ...(input.updateId ? { updateId: input.updateId } : {}),
                ...(diagnostic ? { diagnosticId, diagnostic } : {}),
                ...('severity' in input ? { severity: input.severity } : {}),
                ...('steps' in input && input.steps ? { steps: (typeof input.steps === 'string' ? [input.steps] : input.steps).map((step, index) => clean(step, 'steps.' + index)) } : {}),
                ...('expected' in input && input.expected ? { expected: clean(input.expected, 'expected') } : {}),
                ...('actual' in input && input.actual ? { actual: clean(input.actual, 'actual') } : {}),
                createdAt: now(), updatedAt: now(), context, history: [], redacted: redactedFields.length > 0, redaction: redactionReceipt(0, redactedFields),
            };
            const bytes = Buffer.byteLength(JSON.stringify(record));
            if (bytes > REPORT_CREATE_BYTES)
                throw new InputError([{ path: 'report', problem: `Maximum ${REPORT_CREATE_BYTES} UTF-8 JSON bytes including report metadata; submitted ${bytes}. Split very large material into linked reports.`, maximum: REPORT_CREATE_BYTES, actual: bytes, unit: 'bytes' }], undefined, { schemaTool: "kanvas.guide", topic: 'feedback' });
            (await this.store.transaction(async () => {
                (await this.store.put('report', record));
                (await this.store.db.prepare('INSERT INTO requests VALUES(?,?,?,?,?,?)').run(bucket, identity(principal), input.requestId, digest, record.id, 'report'));
            }));
            if (input.sessionId)
                this.access.changed(input.sessionId);
            return record;
        });
    }
    async read(principal: AuthPrincipal, input: ReportsReadInput): Promise<ReportPage<ReportRecord|ReportSummary>> {
        return this.store.snapshot(async () => {
            let where = "(value::jsonb->>'authorId')=?", params: (string | number)[] = [principal.userId];
            if (input.allAccounts) {
                await this.access.account(principal, false);
                if (!await this.access.serviceAdmin(principal))
                    throw new AppError('FORBIDDEN', 'All-account review requires a service administrator.', 403);
                where = '1=1';
                params = [];
            }
            else if (input.sessionId) {
                await this.access.session(principal, input.sessionId, 'viewer', false, true);
                where = 'session_id=?';
                params = [input.sessionId];
            }
            else
                await this.access.account(principal, false);
            if (input.allAccounts && input.sessionId) {
                where += ' AND session_id=?';
                params.push(input.sessionId);
            }
            let cursor: number | undefined;
            if (input.afterId) {
                const row = (await this.store.db.prepare(`SELECT rowid FROM documents WHERE kind='report' AND ${where} AND id=?`).get(...params, input.afterId));
                if (!row)
                    throw new AppError('INVALID_CURSOR', 'Read reports again without a cursor.');
                cursor = Number(row.rowid);
            }
            const filters = ["kind='report'", where], filterParams: (string | number)[] = [...params];
            if(input.kind!=='all'){filters.push("(value::jsonb->>'kind')=?");filterParams.push(input.kind);}
            if(input.status!=='all'){filters.push("(value::jsonb->>'status')=?");filterParams.push(input.status);}
            if(input.reportId){filters.push('id=?');filterParams.push(input.reportId);}
            if(input.createdBefore){filters.push("(value::jsonb->>'createdAt')::timestamptz < ?::timestamptz");filterParams.push(input.createdBefore);}
            if(input.createdAfter){filters.push("(value::jsonb->>'createdAt')::timestamptz > ?::timestamptz");filterParams.push(input.createdAfter);}
            // Literal case-insensitive substring, not LIKE wildcards or a regular expression.
            if(input.title){filters.push("strpos(lower(value::jsonb->>'title'),lower(?))>0");filterParams.push(input.title);}
            const condition=filters.join(' AND ');
            const count=await this.store.db.prepare('SELECT count(*) AS total FROM documents WHERE '+condition).get(...filterParams);
            const summary=input.fields==='summary', limit=Math.min(input.limit,summary?200:20);
            // SQL projection avoids fetching long prose/history in summary mode.
            const projection=summary ? "jsonb_build_object('id',id,'title',value::jsonb->'title','kind',value::jsonb->'kind','status',value::jsonb->'status','createdAt',value::jsonb->'createdAt','updatedAt',value::jsonb->'updatedAt','revision',value::jsonb->'revision')::text" : 'value';
            const rows=await this.store.db.prepare('SELECT '+projection+' AS value FROM documents WHERE '+condition+' AND (?::bigint IS NULL OR rowid<?) ORDER BY rowid DESC LIMIT ?').all(...filterParams,cursor??null,cursor??null,limit+1);
            const reports: (ReportRecord|ReportSummary)[]=[];
            let bytes=0;
            for(const row of rows){
                const value=String(row.value),size=Buffer.byteLength(value);
                if(reports.length && (reports.length>=limit || bytes+size>REPORT_RECORD_BYTES))break;
                reports.push(JSON.parse(value));bytes+=size;
            }
            const hasMore=rows.length>reports.length;
            return {reports,totalCount:Number(count?.total??0),hasMore,serviceAdmin:await this.access.serviceAdmin(principal),...(hasMore&&reports.length?{nextCursor:reports.at(-1)!.id}:{})};
        });
    }

    async patch(principal: AuthPrincipal, input: ReportPatchInput): Promise<ReportRecord> {
        return this.store.atomic(async () => {
            await this.access.account(principal, true);
            const record = await this.store.get<ReportRecord>('report', input.reportId);
            if (!record || record.authorId !== principal.userId)
                throw new AppError('NOT_FOUND', 'This report is unavailable.', 404);
            // A selected-session grant cannot reach another session through an ID.
            if (record.sessionId)
                await this.access.session(principal, record.sessionId, 'viewer', true, true);
            assertExpectedRevision(input.expectedRevision, record.revision);
            const redactedFields: string[] = [];
            const clean = (value: string, field: string) => { const result = redactReportText(value); if (result !== value) redactedFields.push(field); record.redacted ||= result !== value; return result; };
            if (input.title !== undefined)
                record.title = clean(input.title, 'title');
            if (input.description !== undefined)
                record.description = clean(input.description, 'description');
            record.revision++;
            record.updatedAt = now();
            record.history = [...record.history, { status: record.status, note: clean(input.note, 'note'), actorId: principal.userId, createdAt: record.updatedAt }];
            record.redaction = redactionReceipt(record.revision, redactedFields);
            while (record.history.length > 1 && Buffer.byteLength(JSON.stringify(record)) > REPORT_RECORD_BYTES)
                record.history.shift();
            if (Buffer.byteLength(JSON.stringify(record)) > REPORT_RECORD_BYTES)
                throw new AppError('LIMIT_EXCEEDED', 'The report exceeds its UTF-8 storage budget. Shorten the update.');
            await this.store.put('report', record);
            if (record.sessionId)
                this.access.changed(record.sessionId);
            return record;
        });
    }
    async update(principal: AuthPrincipal, input: ReportUpdateInput): Promise<ReportRecord|ReportReceipt> {
        return this.store.atomic(async () => {
            const record = required(await this.store.get<ReportRecord>('report', input.reportId));
            if (input.sessionId && record.sessionId !== input.sessionId)
                throw new AppError('NOT_FOUND', 'This report is unavailable.', 404);
            if (record.sessionId)
                await this.access.session(principal, record.sessionId, 'owner', true, true);
            else {
                await this.access.account(principal, true);
                if (record.authorId !== principal.userId && !await this.access.serviceAdmin(principal))
                    throw new AppError('NOT_FOUND', 'This report is unavailable.', 404);
            }
            assertExpectedRevision(input.expectedRevision, record.revision);
            const note = redactReportText(input.note);
            record.redacted ||= note !== input.note;
            record.redaction = redactionReceipt(record.revision + 1, note !== input.note ? ['note'] : []);
            record.status = input.status;
            record.revision++;
            record.updatedAt = now();
            record.history = [...record.history, { status: input.status, note, actorId: principal.userId, createdAt: record.updatedAt }];
            // Keep the full report bounded, including its review history and UTF-8 text.
            while (record.history.length > 1 && Buffer.byteLength(JSON.stringify(record)) > REPORT_RECORD_BYTES)
                record.history.shift();
            const bytes = Buffer.byteLength(JSON.stringify(record));
            if (bytes > REPORT_RECORD_BYTES)
                throw new InputError([{ path: 'note', problem: `This note makes the report ${bytes} UTF-8 JSON bytes; maximum ${REPORT_RECORD_BYTES}. Shorten the note without changing the original report.`, maximum: REPORT_RECORD_BYTES, actual: bytes, unit: 'bytes' }], undefined, { schemaTool: "kanvas.guide", topic: 'feedback' });
            (await this.store.put('report', record));
            if (record.sessionId)
                this.access.changed(record.sessionId);
            return input.fields==='full' ? record : this.receipt(record);
        });
    }
    private receipt(record: ReportRecord|ReportReceipt): ReportReceipt {
        const {id,status,revision,updatedAt}=record;
        // Warn only when this write actually removed sensitive text.
        return {id,status,revision,updatedAt,...(record.redaction?.changed?{redaction:record.redaction}:{})};
    }
    async updateMany(principal: AuthPrincipal, input: ReportsUpdateInput) {
        input=reportsUpdateSchema.parse(input);
        return this.store.atomic(async()=>{
            const reports: ReportReceipt[]=[];
            for(const [index,item] of input.reports.entries()){
                let result: ReportRecord|ReportReceipt;
                try { result=await this.update(principal,{...item,status:input.status,note:input.note}); }
                catch(error){
                    // Single-report advice says the optional guard may be omitted; bulk
                    // revisions are mandatory. Name the stale item by position only.
                    if(error instanceof AppError&&error.code==='REVISION_CONFLICT'&&'currentRevision' in error&&Number.isSafeInteger(error.currentRevision))
                        throw Object.assign(new AppError('REVISION_CONFLICT',`Revision conflict at reports[${index}]: its current revision is ${error.currentRevision}. The whole batch rolled back; read current revisions and resubmit every item with its current expectedRevision.`,409),{currentRevision:error.currentRevision});
                    throw error;
                }
                reports.push(this.receipt(result));
            }
            return {atomic:true,updatedCount:reports.length,reports};
        });
    }
}
