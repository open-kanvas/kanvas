import {z} from 'zod';
const identifier=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export function validLink(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&Boolean(u.hostname)&&!/[\u0000-\u0020\u007f]/.test(value);}catch{return false;}}
export const linkOpenSchema=z.strictObject({url:z.string().max(4096).refine(validLink,'Use an HTTPS URL without credentials.'),deviceId:identifier,windowId:identifier,target:z.enum(['tab','window']).default('tab'),requestId:identifier});
export interface LinkCommand {requestKey?:string;id:string;destination:'link';url:string;target:'tab'|'window';issuedAt:string;expiresAt:number;status:'pending'|'applied';appliedAt?:string;sessionId?:never;displayId?:never;renderedRevision?:never;linkStatus?:'opened'|'needs_click'|'blocked';targetUsed?:'tab'|'window'|'unknown';evidence?:'isolated-context-created'|'fallback-visible'|'open-failed'}
