import {createHash} from 'node:crypto';
export const FEEDBACK_OFFER = 'If useful, ask what the user intended and offer a bug report (kanvas.error.report), improvement idea or general feedback (kanvas.feedback.submit). File only on explicit request or consent; never auto-file or nag. Capture intent, operation, safe error code and diagnostic reference, expected/actual outcome and minimal reproduction—not credentials, headers or private payloads. If already offered this episode/session, do not offer again.';
const IDLE_MS=30*60_000, RETRY_MS=120_000, MAX_ENTRIES=5000;
interface Episode {at:number;lastAt:number;operation:string;count:number;failed:boolean;offered:boolean}
/** Process-local hints only. No arguments, error text, session IDs or raw identity retained.
 * Saturation suppresses offers instead of evicting dedup records and causing nags. */
export class FeedbackOffers {
 private episodes=new Map<string,Episode>();
 constructor(private clock=Date.now){}
 clear(){this.episodes.clear();}
 observe(identity:string,operation:string,failed:boolean):{feedbackOffer?:string;frictionRecovered?:true}{
  if(/kanvas\.(feedback\.|error\.report|reports?\.|board\.)/.test(operation))return {};
  const now=this.clock(),key=createHash('sha256').update(identity).digest('hex');
  for(const [k,v] of this.episodes)if(now-v.at>=IDLE_MS)this.episodes.delete(k);
  let e=this.episodes.get(key);
  if(!e){if(this.episodes.size>=MAX_ENTRIES)return {};e={at:now,lastAt:now,operation,count:0,failed:false,offered:false};this.episodes.set(key,e);}
  const recovering=e.failed&&!failed&&now-e.lastAt<RETRY_MS;
  e.count=e.operation===operation&&now-e.lastAt<RETRY_MS?e.count+1:1;e.operation=operation;e.at=now;e.lastAt=now;e.failed=failed;
  // Repeated successful execution may be legitimate; this is only an optional offer,
  // never an assertion that content failed. Discovery needs a longer streak.
  const friction=failed||recovering||e.count>=(operation==='discovery'?5:3);
  const offer=friction&&!e.offered;if(offer)e.offered=true;
  return {...(offer?{feedbackOffer:FEEDBACK_OFFER}:{}),...(recovering?{frictionRecovered:true as const}:{})};
 }
 decorate<T extends {content:unknown[];structuredContent?:unknown;isError?:boolean}>(result:T,identity:string,operation:string):T {
  const hint=this.observe(identity,operation,result.isError===true);if(!Object.keys(hint).length)return result;
  const original=result.structuredContent;
  const structuredContent=original&&typeof original==='object'?{...original,...hint}:undefined;
  let mirrored=false;
  const content=result.content.map(item=>{const block=item as {type?:string;text?:string};if(structuredContent&&block.type==='text'&&block.text){try{if(JSON.stringify(JSON.parse(block.text))===JSON.stringify(original)){mirrored=true;return {...block,text:JSON.stringify(structuredContent)};}}catch{}}return item;});
  if(!mirrored)content.push({type:'text',text:JSON.stringify(hint)});
  return {...result,content,...(structuredContent?{structuredContent}:{})};
 }
}
