import {z} from 'zod';
const ident=z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const seconds=z.number().int().min(1).max(604800);
export const checkinScheduleSchema=z.discriminatedUnion('mode',[
 z.strictObject({mode:z.literal('interval'),seconds}),z.strictObject({mode:z.literal('checkpoints'),names:z.array(z.string().trim().min(1).max(80)).min(1).max(100).refine(a=>new Set(a).size===a.length,'Checkpoint names must be unique.')}),z.strictObject({mode:z.literal('times'),times:z.array(z.number().int().positive().max(8640000000000000)).min(1).max(100).refine(a=>a.every((x,i)=>i===0||x>a[i-1]),'Time points must be strictly increasing.')})]);
export const urgencySchema=z.enum(['quiet','normal','urgent']);
export const deliverySchema=z.enum(['list','notice','push']);
export const decisionSettingsSchema=z.strictObject({
 holdSeconds:seconds.default(60),decisionSeconds:seconds.default(300),holdTimeout:z.enum(['released','stopped']).default('released'),decisionTimeout:z.enum(['expired','denied']).default('expired'),agentsMayAnswer:z.boolean().default(true),
 checkinSeconds:seconds.default(300),checkinMiss:z.enum(['paused','stopped','missed']).default('paused'),graceSeconds:z.number().int().min(0).max(86400).default(30),
 delivery:z.strictObject({quiet:deliverySchema.default('list'),normal:deliverySchema.default('notice'),urgent:deliverySchema.default('push')}).default({quiet:'list',normal:'notice',urgent:'push'}),
 quietStart:z.number().int().min(0).max(23).default(22),quietEnd:z.number().int().min(0).max(23).default(7),notificationContent:z.boolean().default(false),
 checkinSchedule:checkinScheduleSchema.nullable().optional(),allowedAcknowledgerIds:z.array(ident).max(20).nullable().optional(),escalationAgentId:ident.nullable().optional(),escalationUserId:ident.nullable().optional(),escalationName:z.string().trim().min(1).max(80).nullable().optional(),expectedReportSeconds:seconds.nullable().optional(),
});
export type DecisionSettings=z.infer<typeof decisionSettingsSchema>;
// Explicit no-default PATCH contract: omission is not a reset, including nested routing.
export const decisionSettingsPatch=z.strictObject({
 holdSeconds:seconds.optional(),decisionSeconds:seconds.optional(),holdTimeout:z.enum(['released','stopped']).optional(),decisionTimeout:z.enum(['expired','denied']).optional(),agentsMayAnswer:z.boolean().optional(),
 checkinSeconds:seconds.optional(),checkinMiss:z.enum(['paused','stopped','missed']).optional(),graceSeconds:z.number().int().min(0).max(86400).optional(),
 delivery:z.strictObject({quiet:deliverySchema.optional(),normal:deliverySchema.optional(),urgent:deliverySchema.optional()}).optional(),quietStart:z.number().int().min(0).max(23).optional(),quietEnd:z.number().int().min(0).max(23).optional(),notificationContent:z.boolean().optional(),
 checkinSchedule:checkinScheduleSchema.nullable().optional(),allowedAcknowledgerIds:z.array(ident).max(20).nullable().optional(),escalationAgentId:ident.nullable().optional(),escalationUserId:ident.nullable().optional(),escalationName:z.string().trim().min(1).max(80).nullable().optional(),expectedReportSeconds:seconds.nullable().optional(),
});
export function mergeDecisionSettings(base:DecisionSettings,patch:z.infer<typeof decisionSettingsPatch>={}){return decisionSettingsSchema.parse({...base,...patch,delivery:{...base.delivery,...patch.delivery}});}
export const notificationContentSchema=z.strictObject({title:z.string().trim().min(1).max(80),body:z.string().trim().min(1).max(240)}).refine(a=>!/(?:ksa_[\w-]+\.|Bearer\s|(?:password|secret|api[_ -]?key|token)\s*[:=]|https?:\/\/\S+[?&](?:key|token|secret)=)/i.test(a.title+' '+a.body),'Do not include credentials in lock-screen notifications.');
export const decisionCreateSchema=z.strictObject({sessionId:ident,requestId:ident,kind:z.enum(['decision','hold','checkin']),title:z.string().trim().min(1).max(240).default('Still fine to continue?'),preview:z.string().max(2000).optional(),options:z.array(z.string().trim().min(1).max(120)).min(1).max(8).optional(),urgency:urgencySchema.default('normal'),policyId:ident.optional(),timeoutSeconds:seconds.optional(),waitMs:z.number().int().min(0).max(30000).default(0),notification:notificationContentSchema.optional(),direction:z.enum(['human','agent']).default('human'),schedule:checkinScheduleSchema.optional(),checkpoint:z.string().trim().min(1).max(80).optional()});
export const decisionReadSchema=z.strictObject({sessionId:ident,itemId:ident.optional(),waitMs:z.number().int().min(0).max(30000).default(0),afterRevision:z.number().int().nonnegative().optional()});
export const decisionAnswerSchema=z.strictObject({sessionId:ident,itemId:ident,requestId:ident,expectedRevision:z.number().int().nonnegative(),outcome:z.enum(['approved','denied','answered','stopped','released','acknowledged']),value:z.string().trim().min(1).max(2000).optional()});
export const decisionWithdrawSchema=z.strictObject({sessionId:ident,itemId:ident,requestId:ident,expectedRevision:z.number().int().nonnegative()});
export const decisionCheckpointSchema=z.strictObject({sessionId:ident,itemId:ident,requestId:ident,checkpoint:z.string().trim().min(1).max(80).optional()});
export const decisionPolicySchema=z.strictObject({id:ident.optional(),name:z.string().trim().min(1).max(80),rules:z.string().max(8000),settings:decisionSettingsPatch,expectedRevision:z.number().int().nonnegative().optional()});
export const decisionGrantSchema=z.strictObject({sessionId:ident,keyId:ident,policyId:ident,mayAnswer:z.boolean().default(false)});
export const decisionShowSchema=z.strictObject({sessionId:ident,itemId:ident.optional(),displayId:ident,durationMs:z.number().int().min(1000).max(120000).nullable().default(30000)});
export interface DecisionActor {kind:'human'|'agent'|'system';id:string;name:string}
export type DecisionStatus='scheduled'|'pending'|'approved'|'denied'|'answered'|'stopped'|'released'|'expired'|'withdrawn'|'acknowledged'|'missed'|'paused'|'stalled';
export interface DecisionItem {id:string;sessionId:string;ownerId:string;creator:DecisionActor;creatorAuthority?:{sessionAgentKeyId?:string;sessionAgentSessionId?:string;tokenId?:string;oauthAccessId?:string;browserId?:string};kind:'decision'|'hold'|'checkin';title:string;preview?:string;options?:string[];urgency:z.infer<typeof urgencySchema>;policyId?:string;policyRevision?:number;policyName?:string;policyRules?:string;settings:DecisionSettings&{deliveryMode:'list'|'notice'|'push'};status:DecisionStatus;revision:number;createdAt:number;deadlineAt:number;availableAt?:number;finishedAt?:number;answeredBy?:DecisionActor;answer?:string;direction:'human'|'agent';schedule?:z.infer<typeof decisionCreateSchema>['schedule'];seriesId?:string;occurrence:number;checkpoint?:string;remindedAt?:number;escalatedAt?:number;notification?:z.infer<typeof notificationContentSchema>}
export interface DecisionPolicy {id:string;ownerId:string;name:string;rules:string;settings:z.infer<typeof decisionSettingsPatch>;revision:number}
export const DECISION_LIMITS={pendingPerSession:100,retainedPerSession:1000,retentionDays:30,waiters:32,policies:50};
export function decisionActions(item:Pick<DecisionItem,'kind'>){return item.kind==='hold'?['stopped','released'] as const:item.kind==='checkin'?['acknowledged','stopped'] as const:['approved','denied','answered'] as const;}
export function effectiveDelivery(settings:DecisionSettings,urgency:z.infer<typeof urgencySchema>,at:number){const hour=new Date(at).getUTCHours(),quiet=settings.quietStart===settings.quietEnd?false:settings.quietStart<settings.quietEnd?hour>=settings.quietStart&&hour<settings.quietEnd:hour>=settings.quietStart||hour<settings.quietEnd;return quiet&&urgency!=='urgent'?'list':settings.delivery[urgency];}
