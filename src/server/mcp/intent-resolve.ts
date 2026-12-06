import type {KanvasService} from '../domain.js';
import type {AuthPrincipal} from '../auth.js';
import {publicReference} from './operations.js';
import {CANONICAL_TOOLS} from './canonical.js';
import {operationCatalog} from './discovery.js';
import {intentResolveSchema,INTENT_EXAMPLES} from './intent-schema.js';
const boundary='Documentation-only argument preparation. No live state, target lookup, authorization grant, mutation or execution. Read current state through kanvas_operate, then supply exact arguments; execution rechecks authority and revisions.';
/** Pure documentation resolver: neither account reads nor implicit target selection. */
export async function resolveIntent(_service:KanvasService,_p:AuthPrincipal,raw:unknown){
 const input=intentResolveSchema.parse(raw),query=input.query.toLowerCase();
 const choices=[
  {name:'kanvas.selection.set',family:'filter/sort/highlight',match:/\b(filter|sort|highlight|only errors|only warnings)\b/.test(query)},
  {name:'kanvas.navigation.control',family:'navigate/scroll/zoom',match:/\b(navigate|scroll|zoom|next page|previous page)\b/.test(query)},
  {name:'kanvas.view.patch',family:'patch/edit',match:/\b(patch|edit|append|replace)\b/.test(query)},
  {name:'kanvas.publish',family:'publish/target',match:/\b(publish|show supplied|send supplied)\b/.test(query)},
  {name:/\b(interaction|interactions|clicks|feedback)\b/.test(query)?'kanvas.interactions.read':'kanvas.display.current',family:'inspect/interaction',match:/\b(inspect|current screen|interactions|clicks|feedback)\b/.test(query)},
 ].filter(x=>x.match);
 if(/\b(calculate|compute|aggregate|average|median|sum)\b/.test(query)||(/\b(overview|root window)\b/.test(query)&&/\b(navigate|scroll|zoom)\b/.test(query)))return {status:'unsupported',missingFields:['intent outside this resolver'],examples:INTENT_EXAMPLES,boundary};
 if(choices.length!==1)return {status:choices.length?'ambiguous':'unsupported',alternatives:choices.map(x=>({operationId:x.name,family:x.family})),missingFields:['intent'],examples:INTENT_EXAMPLES,boundary};
 const choice=choices[0],definition=CANONICAL_TOOLS.find(x=>x.name===choice.name)!,detail=operationCatalog().find(x=>x.id===choice.name)!.detail(),args:Record<string,unknown>={...input.parameters};
 if(!Object.hasOwn(args,'sessionId')&&(input.sessionId??input.activeContext?.sessionId))args.sessionId=input.sessionId??input.activeContext?.sessionId;
 if(!Object.hasOwn(args,'displayId')&&input.displayId&&choice.name!=='kanvas.publish')args.displayId=input.displayId;
 if(choice.name==='kanvas.publish'&&!Object.hasOwn(args,'displayIds')&&input.displayId)args.displayIds=[input.displayId];
 if(choice.name==='kanvas.navigation.control'&&!Object.hasOwn(args,'navigation')){
  const navigation=/\bscroll.*bottom\b/.test(query)?{action:'scroll',y:1}:/\bscroll.*top\b/.test(query)?{action:'scroll',y:0}:/\bnext page\b/.test(query)?{action:'page',direction:'next'}:/\bprevious page\b/.test(query)?{action:'page',direction:'previous'}:undefined;
  if(navigation)args.navigation=navigation;
 }
 const parsed=definition.schema.safeParse(args),missing=new Set<string>(parsed.success?[]:parsed.error.issues.map(i=>i.path.join('.')||'arguments'));
 if(input.targetRef)missing.add('explicit sessionId/displayId (targetRef lookup requires an Operate read)');
 const ready=parsed.success&&!missing.size,reference=publicReference(choice.name)!;
 return {operationId:choice.name,tool:reference.tool,family:choice.family,inputSchema:detail.inputSchema,annotations:detail.annotations,status:ready?'ready':'needs_input',arguments:parsed.success?parsed.data:args,fieldSources:Object.fromEntries(Object.keys(args).map(k=>[k,'supplied arguments or explicit documentation context'])),missingFields:[...missing],uncertainty:['Current account access, target existence, revisions, source fields and receiver delivery were not read or verified.'],boundary,next:ready?reference.tool:'Read needed current state through kanvas_operate, then supply missing arguments.',...(ready?{call:{tool:reference.tool,arguments:{operationId:choice.name,arguments:parsed.data}}}:{})};
}
