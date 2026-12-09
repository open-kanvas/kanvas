import {paneScale,SPLIT_MIN_SCALE} from '../../shared/split-fit';
/** Fit the real pane-local layout, including internal scrolling regions. Never inspect supplied frames. */
export function installPaneFit(frame:HTMLIFrameElement,onPaint:()=>void,manualScale?:number){
 const doc=frame.contentDocument;if(!doc)return()=>{};
 let raf=0,paint=0,alive=true,dirty=false,lastWidth=0,lastHeight=0,lastScale=1;
 // Coalesce responsive updates: SVG mutations must not cancel every paint.
 const fit=()=>{
  if(!alive)return;
  delete frame.dataset.fitMeasured;dirty=true;
  if(raf||paint)return;
  raf=requestAnimationFrame(()=>{
  raf=0;dirty=false;
  if(!alive||!frame.clientWidth||!frame.clientHeight)return;
  const root=doc.body.firstElementChild as HTMLElement|null;if(!root)return;
  const width=frame.clientWidth,height=frame.clientHeight;
  // Same-size child reflows retain their current coordinate space. Resetting
  // zoom with an SVG still sized for the expanded layout creates a 1/.65 loop.
  // Real pane resizing starts a new fit; otherwise scale converges downward.
  let scale=manualScale??(width===lastWidth&&height===lastHeight?lastScale:1);
  root.style.zoom=String(scale);root.style.width=width/scale+'px';root.style.height=height/scale+'px';
  // Visible glyph ink can exceed a line box without clipping. Count viewport
  // crossings and clipped/scrolling regions, not every descendant's scrollHeight.
  const overflow=(scale:number)=>{
   let x=0,y=0;
   for(const el of [root,...Array.from(root.querySelectorAll<HTMLElement>('*'))]){
    if(!el.clientWidth||!el.clientHeight||el.tagName==='IFRAME'||el.classList.contains('sr-only'))continue;
    const style=getComputedStyle(el);if(style.visibility==='hidden')continue;
    const box=el.getBoundingClientRect(),dx=Math.max(0,el.scrollWidth-el.clientWidth)*scale,dy=Math.max(0,el.scrollHeight-el.clientHeight)*scale;
    x=Math.max(x,box.right+dx-width,-box.left,style.overflowX==='visible'?0:dx);
    y=Math.max(y,box.bottom+dy-height,-box.top,style.overflowY==='visible'?0:dy);
   }
   return {x:Math.max(0,x),y:Math.max(0,y)};
  };
  if(manualScale===undefined){
   const natural=overflow(scale);scale=Math.max(SPLIT_MIN_SCALE,scale*paneScale(width,height,width+natural.x,height+natural.y));
   // Reflow can reveal more overflow (container units and wrapped text). Bounded convergence.
   for(let pass=0;pass<3;pass++){
    root.style.zoom=String(scale);root.style.width=width/scale+'px';root.style.height=height/scale+'px';
    const {x,y}=overflow(scale);
    const next=Math.max(SPLIT_MIN_SCALE,scale*Math.min(width/(width+x),height/(height+y)));if(scale-next<.005)break;scale=next;
   }
  }
  root.style.zoom=String(scale);root.style.width=width/scale+'px';root.style.height=height/scale+'px';frame.dataset.fitScale=String(scale);frame.dataset.fitWidth=String(width);frame.dataset.fitHeight=String(height);
  lastWidth=width;lastHeight=height;lastScale=scale;
  paint=requestAnimationFrame(()=>{
   paint=0;if(!alive)return;
   if(frame.clientWidth!==width||frame.clientHeight!==height){fit();return;}
   const {x,y}=overflow(scale);frame.dataset.fitOverflowX=String(Math.max(0,x));frame.dataset.fitOverflowY=String(Math.max(0,y));frame.dataset.fitMode=manualScale===undefined?'auto':'manual';frame.dataset.fitMeasured='true';onPaint();frame.dispatchEvent(new Event('kanvas-pane-fit',{bubbles:true}));
   if(dirty)fit();
  });
 });};
 const resize=new ResizeObserver(fit);resize.observe(frame);
 const mutation=new MutationObserver(fit);mutation.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','src','width','height']});
 doc.addEventListener('load',fit,true);doc.fonts?.addEventListener('loadingdone',fit);doc.fonts?.ready.then(()=>{if(alive)fit();});fit();
 return()=>{alive=false;cancelAnimationFrame(raf);cancelAnimationFrame(paint);resize.disconnect();mutation.disconnect();doc.removeEventListener('load',fit,true);doc.fonts?.removeEventListener('loadingdone',fit);};
}
export function paneOverflow(root:HTMLElement){const frames=Array.from(root.querySelectorAll<HTMLIFrameElement>('iframe.split-pane'));return {pending:frames.some(f=>f.dataset.fitMeasured!=='true'||Number(f.dataset.fitWidth)!==f.clientWidth||Number(f.dataset.fitHeight)!==f.clientHeight),maxX:Math.max(0,...frames.map(f=>Number(f.dataset.fitOverflowX)||0)),maxY:Math.max(0,...frames.map(f=>Number(f.dataset.fitOverflowY)||0))};}

/** A stored zoom is not a paint receipt. Check actual leaves, including auto-fit after a reset. */
export function paneZoomPainted(root:HTMLElement,ids:string[],scales:{paneId:string;scale:number}[]){
 const frames=Array.from(root.querySelectorAll<HTMLIFrameElement>('iframe.split-pane'));
 return ids.length>0&&ids.every(id=>{
  const frame=frames.find(f=>f.closest<HTMLElement>('.split-leaf')?.dataset.paneId===id),scale=scales.find(s=>s.paneId===id)?.scale;
  return frame?.dataset.fitMeasured==='true'&&frame.dataset.fitMode===(scale===undefined?'auto':'manual')&&(scale===undefined||Number(frame.dataset.fitScale)===scale);
 });
}
