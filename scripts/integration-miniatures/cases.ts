import {TEMPLATE_IDS, type ViewSpec} from '../../src/shared/types';
import {samples} from '../../src/shared/template-examples';
import {leafViewSchema,validateView} from '../../src/shared/view-schemas';
export const registered=[...TEMPLATE_IDS];
export const schemaIds=leafViewSchema.options.map(option=>option.shape.template.value);
export const allIds=[...new Set([...registered,...schemaIds,'presentation','split-screen',...Object.keys(samples)])].sort();
export type MatrixCase={id:string;template:string;view?:ViewSpec;validationError?:string;expectedStatic?:number;note?:string;requiredText?:string};
function checked(id:string,template:string,view:unknown,extra:Partial<MatrixCase>={}):MatrixCase{
 try{return {id,template,view:validateView(structuredClone(view)),...extra};}catch(error){return {id,template,validationError:String(error),...extra};}
}
const remote=['video','website','iframe','web'];
export const cases:MatrixCase[]=allIds.map(id=>checked(id,id,samples[id as keyof typeof samples],{
 ...(remote.includes(id)?{expectedStatic:1}:{}),
 ...(id==='account-template'?{note:'Canonical sample has no expanded HTML; blank private custom-template content is explicitly a coverage gap.'}:{}),
 ...(['overview','display-grid','session-topology','monitor-stream','settings'].includes(id)?{note:'Intentional production preview/placeholder, not live private data; no session or display identity is supplied.'}:{})
}));
const fact={version:1,template:'fact',data:{text:'Safe sibling'}};
for(const template of remote){
 const view=samples[template as keyof typeof samples];
 const deck={version:1,template:'presentation',data:{index:0,slides:[view,fact]}};
 cases.push(checked('nested-presentation-'+template,'presentation',deck,{expectedStatic:1}));
 cases.push(checked('nested-split-'+template,'split-screen',{version:1,template:'split-screen',data:{panes:[{id:'remote',view},{id:'safe',view:fact}]}},{expectedStatic:1}));
 cases.push(checked('nested-grid-deck-'+template,'split-screen',{version:1,template:'split-screen',data:{panes:[{id:'nested',panes:[{id:'deck',view:deck},{id:'remote2',view}]},{id:'safe',view:fact}]}},{expectedStatic:2}));
}
cases.push(checked('checklist-private-detail-probe','checklist',{version:1,template:'checklist',data:{checklistId:'private-probe',checklistRevision:17,highlight:'private-item',expanded:['private-item'],items:[{id:'private-item',number:1,title:'Private detail must not be requested',hasDetail:true}]}},{requiredText:'Private detail must not be requested',note:'Expanded hasDetail projection deliberately lacks detail; FirstViewPreview must never supply session/display identifiers.'}));
const custom={version:1,template:'account-template',data:{templateId:'fixture-only',values:{},html:'<h1>Local custom miniature</h1><p>No private template lookup</p>',css:'body{font:32px system-ui;color:white;background:#151515}'}};
cases.push(checked('account-template-expanded-local','account-template',custom,{note:'Explicit local expanded custom-template fixture; canonical unresolved sample remains separately reported.'}));
