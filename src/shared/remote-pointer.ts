import {z} from 'zod';
const unit=z.number().finite().min(0).max(1);
export const remoteMotionSchema=z.object({revision:z.number().int().nonnegative(),x:unit,y:unit,action:z.enum(['move','tap','pin','hide']),sentAt:z.number().finite().nonnegative(),receiverId:z.string().uuid().optional()}).strict();
export type RemoteMotion=z.infer<typeof remoteMotionSchema>;
export interface RemotePointer extends RemoteMotion {id:string;color:string;requestId?:string;receivedAt:number}
export const clamp=(v:number)=>Math.min(1,Math.max(0,v));
/** Contain-fit letterbox; client coordinates already incorporate CSS zoom and rotation. */
export function mirrorPoint(x:number,y:number,box:{left:number;top:number;width:number;height:number},width:number,height:number){
 const scale=Math.min(box.width/width,box.height/height),w=width*scale,h=height*scale,left=box.left+(box.width-w)/2,top=box.top+(box.height-h)/2;
 if(!scale||x<left||x>left+w||y<top||y>top+h)return;
 return{x:clamp((x-left)/w),y:clamp((y-top)/h)};
}
export function relativePoint(point:{x:number;y:number},dx:number,dy:number,width:number,height:number){return{x:clamp(point.x+dx/Math.max(1,width)),y:clamp(point.y+dy/Math.max(1,height))};}
/** Relative yaw/pitch only, wraparound and low-pass smoothing; never physical screen tracking. */
export function airPoint(origin:{alpha:number;beta:number},sample:{alpha:number;beta:number},prior:{x:number;y:number},sensitivity=1){const delta=(sample.alpha-origin.alpha+540)%360-180;const target={x:clamp(.5-delta/60*sensitivity),y:clamp(.5-(sample.beta-origin.beta)/60*sensitivity)};return{x:prior.x+(target.x-prior.x)*.35,y:prior.y+(target.y-prior.y)*.35};}

/** Preview data must contain no external resources or credentials. Block media/URL-bearing views instead of mounting and then hiding them. */
export function safePointerMirror(view:{template:string;data:unknown}|null|undefined):boolean {
 if(!view||!['fact','table','chart','number','code','text','markdown','checklist','clock','timer','quote','json'].includes(view.template))return false;
 let count=0;const safe=(value:unknown,depth=0):boolean=>{if(++count>20000||depth>20)return false;if(typeof value==='string')return !/(?:https?:|data:|blob:|javascript:|\/\/|<img\b|!\[)/i.test(value);if(Array.isArray(value))return value.every(v=>safe(v,depth+1));if(value&&typeof value==='object')return Object.entries(value).every(([key,v])=>!/(?:token|secret|password|authorization|cookie|credential|url|src|image|photo)/i.test(key)&&safe(v,depth+1));return true;};
 return safe(view.data);
}

export const remoteGeometrySchema=z.object({revision:z.number().int().nonnegative(),width:z.number().min(1).max(20000),height:z.number().min(1).max(20000),scale:z.number().min(.1).max(10),scroll:z.array(z.object({index:z.number().int().min(0).max(127),top:z.number().min(0).max(10000000),left:z.number().min(0).max(10000000)}).strict()).max(128)}).strict();
export type RemoteGeometry=z.infer<typeof remoteGeometrySchema>;
export const REMOTE_SCROLL_SELECTOR='.work-scroll,.table-scroll,.document-content,.code-lines,.transcription-lines,.translation-content,.advanced-chart-body,.render-body';

const pointerId=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const remotePointerControlSchema=z.object({deviceId:pointerId,windowId:pointerId,sessionId:pointerId,displayId:pointerId,receiverId:z.string().uuid().optional(),action:z.enum(['enable','disable','mode','recentre']),mode:z.enum(['mirror','trackpad','air']).optional(),requestId:pointerId,expectedVersion:z.number().int().nonnegative().optional()}).strict().refine(a=>a.action==='disable'||a.receiverId!==undefined,'Choose a live receiving screen.');
export const remotePointerReadSchema=z.object({deviceId:pointerId,windowId:pointerId,sessionId:pointerId}).strict();
export type RemotePointerCommand={id:string;destination:'pointer';sessionId:string;displayId:string;receiverId?:string;action:'enable'|'disable'|'mode'|'recentre';mode:'mirror'|'trackpad'|'air';issuedAt:string;expiresAt:number;status:'pending'|'applied'|'refused'|'unavailable';pointerStatus?:'pending-consent'|'waiting-motion'|'applied'|'refused'|'unavailable';appliedAt?:string};
