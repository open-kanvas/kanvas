import type {ViewSpec} from './types.js';
import {isGridPane,splitDivider,splitGrid,type SplitScreenData} from './split-screen.js';
/** Local fitting only; never changes account/TV text size. Dense content remains scrollable. */
export const SPLIT_MIN_SCALE=.65;
export function paneScale(width:number,height:number,contentWidth:number,contentHeight:number){return Math.max(SPLIT_MIN_SCALE,Math.min(1,width/Math.max(1,contentWidth),height/Math.max(1,contentHeight)));}
/** Advisory authoring minima, not a guarantee for arbitrary content. CSS pixels, never physical pixels. */
export function paneMinimum(template:string){return ['number','clock','countdown','image','qr'].includes(template)?{width:240,height:160}:['table','code','calendar','planner','schedule','checklist'].includes(template)?{width:640,height:360}:{width:480,height:270};}
export function splitFitHint(view:ViewSpec,width?:number,height?:number,device='unknown'){
 if(view.template!=='split-screen')return undefined;
 const reported=Number.isFinite(width)&&Number.isFinite(height)&&(width??0)>0&&(height??0)>0;
 const fallback=/tv/i.test(device)?{width:960,height:540}:/phone|android|iphone/i.test(device)?{width:390,height:844}:{width:1024,height:768};
 const viewport=reported?{width:width!,height:height!}:fallback,data=view.data as unknown as SplitScreenData,divider=splitDivider(data.divider);
 const grid=splitGrid(data.panes.length,data.rows,data.columns,data.direction)!;
 const cell=(w:number,h:number,rows:number,columns:number)=>({width:Math.max(0,(w-(columns-1)*divider.gap)/columns-2*divider.borderWidth),height:Math.max(0,(h-(rows-1)*divider.gap)/rows-2*divider.borderWidth)});
 const outer=cell(viewport.width,viewport.height,grid.rows,grid.columns);
 const panes=data.panes.flatMap(p=>{if(isGridPane(p)){const g=splitGrid(p.panes.length,p.rows,p.columns,p.direction)!;const box=cell(outer.width+2*divider.borderWidth,outer.height+2*divider.borderWidth,g.rows,g.columns);return p.panes.map(leaf=>({id:leaf.id,template:leaf.view.template,...box,minimum:paneMinimum(leaf.view.template)}));}return [{id:p.id,template:p.view.template,...outer,minimum:paneMinimum(p.view.template)}];}).map(p=>({...p,width:Math.floor(p.width),height:Math.floor(p.height),belowMinimum:p.width<p.minimum.width||p.height<p.minimum.height}));
 return {viewportSource:reported?'reported' as const:'device-type-fallback' as const,device,viewport,minimumScale:SPLIT_MIN_SCALE,panes,geometryNote:'Pane sizes exclude configured dividers but not optional outer titles/branding; usable content can be smaller.',note:panes.some(p=>p.belowMinimum)?'Some panes are below their template authoring minimum. Prefer separate views or slides for readable TV content. Pane auto-fit stops at 65%; remaining content scrolls. Check fresh contentOverflowsViewport after paint; estimates are not fit proof.':'Pane geometry is advisory, not content fit proof. Check fresh contentOverflowsViewport after paint. Unknown viewport uses a labelled device-type estimate.'};
}
