import {clientDetailsSchema,type ClientDetails} from './agent-context.js';
import { z } from 'zod';

export const REPORT_STATUSES = ['open', 'investigating', 'resolved', 'dismissed'] as const;
export const REPORT_KINDS = ['feedback', 'error'] as const;
export const REPORT_DESCRIPTION_MAX = 12_000;
export const REPORT_CREATE_BYTES = 48 * 1024;
export const REPORT_RECORD_BYTES = 60 * 1024;
export const REPORT_REPRODUCTION_TEXT_MAX = 3200;
const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const common = {
  sessionId: id.optional(), requestId: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(160), description: z.string().trim().min(1).max(REPORT_DESCRIPTION_MAX),
  displayId: id.optional(), updateId: id.optional(),
  clientDetails:clientDetailsSchema.optional(),
  client: z.enum(['claude', 'chatgpt', 'browser', 'other']).optional(),
};
const contextual=(v:{sessionId?:string;displayId?:string;updateId?:string;diagnosticId?:string},c:z.RefinementCtx)=>{if(!v.sessionId&&(v.displayId||v.updateId||v.diagnosticId))c.addIssue({code:'custom',path:['sessionId'],message:'Supply sessionId when attaching a display, update or diagnostic.'});};
export const feedbackSubmitSchema = z.strictObject({
  ...common,
}).superRefine(contextual);
export const errorReportSchema = z.strictObject({
  ...common, severity: z.enum(['low', 'normal', 'high']).default('normal'),
  diagnosticId: id.optional(),
  // Natural agent prose is a legitimate reproduction, not a malformed list.
  // Preserve the input shape through repeated boundary validation. The report
  // store normalizes prose into one step after validation, without truncation.
  steps: z.union([
    z.array(z.string().trim().min(1).max(400)).max(8),
    z.string().trim().min(1).max(REPORT_REPRODUCTION_TEXT_MAX),
  ]).optional(),
  expected: z.string().trim().max(1000).optional(), actual: z.string().trim().max(1000).optional(),
}).superRefine(contextual);
export const reportsReadSchema = z.strictObject({
  allAccounts:z.boolean().default(false),sessionId: id.optional(), kind: z.enum(['all', ...REPORT_KINDS]).default('all'),
  status: z.enum(['all', ...REPORT_STATUSES]).default('all'),
  fields: z.enum(['full', 'summary']).optional(),
  limit: z.number().int().min(1).max(200).default(10), afterId: id.optional(),
  reportId: id.optional(),
  createdBefore: z.iso.datetime({offset:true}).optional(), createdAfter: z.iso.datetime({offset:true}).optional(),
  title: z.string().trim().min(1).max(160).optional(),
}).superRefine((v,c)=>{
 if(v.fields!=='summary' && v.limit>20)c.addIssue({code:'custom',path:['limit'],message:'Full reports allow at most 20 per page; use fields: summary for up to 200.'});
 if(v.createdAfter && v.createdBefore && Date.parse(v.createdAfter)>=Date.parse(v.createdBefore))c.addIssue({code:'custom',path:['createdBefore'],message:'createdBefore must be later than createdAfter.'});
});
export const reportUpdateSchema = z.strictObject({
  sessionId: id.optional(), reportId: id, expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  fields: z.enum(['full', 'summary']).optional(),
  status: z.enum(REPORT_STATUSES), note: z.string().trim().min(1).max(2000),
});
export type FeedbackInput = z.infer<typeof feedbackSubmitSchema>;
export type ErrorReportInput = z.infer<typeof errorReportSchema>;
export type ReportsReadInput = z.infer<typeof reportsReadSchema>;
export type ReportUpdateInput = z.infer<typeof reportUpdateSchema>;
export interface DiagnosticRecord {
  id: string; sessionId: string; operation: string; code: string;
  /** Optional fixed-registry routing context; canonical operation stays stable. */
  publicTool?: string; publicOperation?: string;
  phase: 'validation' | 'execution' | 'rendering'; createdAt: string;
  template?: string; updateId?: string;
  issues?: { path: string; problem: string }[];
}
export interface ReportRecord {
  id: string; accountId?:string; sessionId?: string; kind: typeof REPORT_KINDS[number]; status: typeof REPORT_STATUSES[number]; revision: number;
  title: string; description: string; authorId: string; agentId?: string; client?: FeedbackInput['client'];
  displayId?: string; updateId?: string; diagnosticId?: string; diagnostic?: DiagnosticRecord;
  category?: 'usability'|'feature'|'quality'|'other'; severity?: ErrorReportInput['severity']; steps?: string[]; expected?: string; actual?: string;
  createdAt: string; updatedAt: string;
  clientDetails?:ClientDetails; clientContext?:{inferred?:{userAgent?:string;clientName?:string;clientVersion?:string};selfReported:ClientDetails;verified:false;conflicts:string[]};
  context: { configRevision?: number; displayRevision?: number; template?: string; updateStatus?: string };
  history: { status: typeof REPORT_STATUSES[number]; note: string; actorId: string; createdAt: string }[];
  /** Historical sticky flag; older records may also reflect URL normalization. */
  redacted: boolean;
  /** Optional for old records; describes only the most recent write. */
  redaction?: { policy: 'sensitive-spans-v1'; revision: number; changed: boolean; fields: string[]; warning?: string };
}
export type ReportSummary = Pick<ReportRecord, 'id'|'title'|'kind'|'status'|'createdAt'|'updatedAt'|'revision'>;
export type ReportReceipt = Pick<ReportRecord, 'id'|'status'|'revision'|'updatedAt'> & { redaction?: ReportRecord['redaction'] };
export interface ReportPage<T = ReportRecord> { reports: T[]; nextCursor?: string; serviceAdmin?:boolean; totalCount: number; hasMore: boolean }

/** One atomic batch: any failed authorization or revision rolls back every item. */
export const reportsUpdateSchema = z.strictObject({
  reports: z.array(z.strictObject({reportId:id, expectedRevision:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)})).min(1).max(100),
  status:z.enum(REPORT_STATUSES), note:z.string().trim().min(1).max(2000),
}).superRefine((value,ctx)=>{if(new Set(value.reports.map(r=>r.reportId)).size!==value.reports.length)ctx.addIssue({code:'custom',path:['reports'],message:'Each reportId must occur only once in an atomic batch.'});});
export type ReportsUpdateInput = z.infer<typeof reportsUpdateSchema>;

/** Author follow-up by stable report ID, independent of filing session context. */
export const reportPatchSchema = z.strictObject({
 reportId: id, expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
 note: z.string().trim().min(1).max(2000),
 title: z.string().trim().min(1).max(160).optional(),
 description: z.string().trim().min(1).max(REPORT_DESCRIPTION_MAX).optional(),
});
export type ReportPatchInput = z.infer<typeof reportPatchSchema>;
