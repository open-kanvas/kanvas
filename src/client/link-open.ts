import {validLink,type LinkCommand} from '../shared/link-open';
export type LinkReceipt={destination:'link';commandId:string;status:'opened'|'needs_click'|'blocked';targetUsed:'tab'|'window'|'unknown';evidence:'isolated-context-created'|'fallback-visible'|'open-failed'};
/** Open a blank same-origin context first, sever its opener synchronously, then
 * navigate through a noreferrer anchor. No remote page ever has an opener and
 * no external handle is retained. window.open(...,'noopener') returns null even
 * on success, so it cannot be used as success evidence. */
export function openIsolatedLink(url:string,target:'tab'|'window'):boolean{
 if(!validLink(url))return false;
 let child:Window|null=null;
 try{
  child=window.open('about:blank','_blank',target==='window'?'popup=yes,width=1000,height=760':'');
  if(!child)return false;
  child.opener=null;
  if(child.opener!==null){child.close();return false;}
  const meta=child.document.createElement('meta');meta.name='referrer';meta.content='no-referrer';child.document.head.append(meta);
  const anchor=child.document.createElement('a');anchor.href=url;anchor.target='_self';anchor.rel='noopener noreferrer';anchor.referrerPolicy='no-referrer';child.document.body.append(anchor);anchor.click();
  child=null;return true;
 }catch{try{child?.close();}catch{}return false;}
}
export function receiveLink(command:LinkCommand,report:(r:LinkReceipt)=>void):()=>void{
 if(command.linkStatus==='opened'||command.status==='applied'||!validLink(command.url)||command.expiresAt<=Date.now())return ()=>{};
 const storageKey='kanvas-link-receipt:'+command.id;
 const receipt=(status:LinkReceipt['status'],evidence:LinkReceipt['evidence']):LinkReceipt=>({destination:'link',commandId:command.id,status,targetUsed:'unknown',evidence});
 const save=(r:LinkReceipt)=>{try{sessionStorage.setItem(storageKey,JSON.stringify(r));}catch{}report(r);};
 try{const old=sessionStorage.getItem(storageKey);if(old){const r=JSON.parse(old) as LinkReceipt;if(r.status==='opened'){report(r);return ()=>{};}}}catch{}
 let attempted=false;try{attempted=Boolean(sessionStorage.getItem(storageKey));}catch{}
 if(!attempted&&openIsolatedLink(command.url,command.target)){save(receipt('opened','isolated-context-created'));return ()=>{};}
 const card=document.createElement('aside');card.setAttribute('role','status');card.dataset.kanvasLink=command.id;
 Object.assign(card.style,{position:'fixed',bottom:'24px',left:'24px',maxWidth:'calc(100vw - 48px)',zIndex:'2147483000',padding:'18px 22px',borderRadius:'12px',background:'#fff',color:'#111',boxShadow:'0 4px 24px #0006',font:'18px system-ui'});
 const link=document.createElement('a');link.href=command.url;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';link.textContent='Open '+new URL(command.url).host;link.style.color='#123f9f';
 link.addEventListener('click',event=>{
  // A suspended tab can wake after expiry before its removal timer runs.
  // Guard native modifier/default navigation as well as observed opens.
  if(command.expiresAt<=Date.now()){event.preventDefault();card.remove();return;}
  // Native modifier clicks retain normal browser semantics but cannot be
  // observed reliably; never upgrade the receipt merely because of a click.
  if(!event.isTrusted||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
  if(openIsolatedLink(command.url,command.target)){event.preventDefault();save(receipt('opened','isolated-context-created'));card.remove();}else save(receipt('needs_click','fallback-visible'));
 });
 card.append(link);document.body.append(card);
 if(card.isConnected)save(receipt('needs_click','fallback-visible'));else save(receipt('blocked','open-failed'));
 const timer=setTimeout(()=>card.remove(),Math.max(0,command.expiresAt-Date.now()));
 return ()=>{clearTimeout(timer);card.remove();};
}
