import {expect,it,vi} from 'vitest';
import {testPolicy,policyCases} from '../fixtures/legal-policy.js';
import {startHarness,success,type Harness} from './harness.js';

async function request(h:Harness,link:()=>string){
 const b=h.browser();
 success(await b.request('POST','/api/auth/email/request',{email:'receipt@example.invalid'}));
 const token=new URL(link()).hash.split('=')[1];
 const details=success(await b.request<{legalPolicy:unknown}>('POST','/api/auth/email/inspect',{token}));
 return {token,details};
}
function consume(h:Harness, token:string, policyAccepted?:unknown){
 return h.browser().request<{user:{id:string}}>('POST','/api/auth/email/consume',{token,confirm:true,policyAccepted});
}
it.each(policyCases)('starts and signs in with $name settings',async({policy})=>{
 let url='';const h=await startHarness({legalPolicy:policy??undefined,signinMailer:async(_email,link)=>{url=link;}});
 try{
  const first=await request(h,()=>url);
  expect(first.details.legalPolicy).toEqual(policy&&Object.values(policy).some(Boolean)?{privacyUrl:'',termsUrl:'',version:'',...policy}:null);
  const user=success(await consume(h,first.token)).user;
  expect(await h.runtime.store.list('legal-acceptance')).toEqual([]);
  const second=await request(h,()=>url);success(await consume(h,second.token,true));
  expect(await h.runtime.store.list('legal-acceptance')).toEqual(policy?.version?[expect.objectContaining({userId:user.id,version:policy.version})]:[]);
  expect((await consume(h,second.token,true)).status).toBe(410);
 }finally{await h.close();}
});
it('honours the displayed version after restart and preserves first and historical receipts',async()=>{
 let url='';const signinMailer=async(_email:string,link:string)=>{url=link;};
 const first=await startHarness({legalPolicy:testPolicy,signinMailer});
 try{
  const initial=await request(first,()=>url),{user}=success(await consume(first,initial.token));
  const historical={id:user.id+':next',userId:user.id,version:'next',acceptedAt:'2020-01-01',method:'email-confirmation',documentHash:'historical'};
  await first.runtime.store.put('legal-acceptance',historical);
  const pending=await request(first,()=>url);await first.shutdown();
  const next=await startHarness({database:first.database,legalPolicy:{version:'next'},signinMailer});
  try{
   success(await consume(next,pending.token,true));
   const records=await next.runtime.store.list('legal-acceptance');
   expect(records).toEqual([historical,expect.objectContaining({...testPolicy,userId:user.id})]);
   const another=await request(next,()=>url);success(await consume(next,another.token,true));
   expect(await next.runtime.store.list('legal-acceptance')).toEqual(records);
  }finally{await next.close();}
 }finally{await first.close();}
});
it('does not undo sign-in if optional receipt storage fails',async()=>{
 let url='';const h=await startHarness({signinMailer:async(_email,link)=>{url=link;}});
 try{
  const {token}=await request(h,()=>url),store=h.runtime.store,put=store.put.bind(store);
  vi.spyOn(store,'put').mockImplementation(async(kind,value)=>{if(kind==='legal-acceptance')throw new Error('receipt unavailable');await put(kind,value);});
  success(await consume(h,token,true));expect((await consume(h,token,true)).status).toBe(410);
 }finally{await h.close();}
});
