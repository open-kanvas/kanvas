import {expect,it} from 'vitest';
import {configuredPolicy} from '../../src/server/legal.js';
import {testPolicy} from '../fixtures/legal-policy.js';
import {startHarness,success} from './harness.js';

it('requires a complete policy or no policy',()=>{
 expect(configuredPolicy()).toBeNull();
 expect(configuredPolicy({privacyUrl:'',termsUrl:'',version:''})).toBeNull();
 expect(configuredPolicy(testPolicy)).toEqual(testPolicy);
 for(const field of ['privacyUrl','termsUrl','version']) expect(()=>configuredPolicy({...testPolicy,[field]:''})).toThrow();
 for(const version of [' bad','bad:id','/','x'.repeat(81),'a\nb']) expect(()=>configuredPolicy({...testPolicy,version})).toThrow();
});
it.each(['not a URL','javascript:alert(1)','//example.org/t','http://example.org/t','https:///t','https://u:p@example.org','https://foo\\bar/p','https://ex\nample.org'])('rejects invalid policy address %j',url=>{
 for(const field of ['privacyUrl','termsUrl'])expect(()=>configuredPolicy({...testPolicy,[field]:url})).toThrow();
});
it('keeps historical acceptance intact and never invents acceptance when unconfigured',async()=>{
 let link='';const h=await startHarness({legalPolicy:undefined,signinMailer:async(_email,url)=>{link=url;}});
 try{
   const b=h.browser(),email='historical@example.invalid';
   success(await b.request('POST','/api/auth/email/request',{email}));
   const first=success(await b.request<{user:{id:string}}>('POST','/api/auth/email/consume',{token:new URL(link).hash.split('=')[1],confirm:true}));
   expect(await h.runtime.store.list('legal-acceptance')).toEqual([]);
   const historical={id:first.user.id+':old',userId:first.user.id,version:'old',acceptedAt:'2020-01-01',method:'email-confirmation',documentHash:'historical'};
   await h.runtime.store.put('legal-acceptance',historical);
   expect(success(await b.request('GET','/api/auth/options'))).toMatchObject({legalPolicy:null});
   success(await b.request('POST','/api/auth/email/request',{email}));
   const token=new URL(link).hash.split('=')[1];
   expect(success(await b.request('POST','/api/auth/email/inspect',{token}))).toMatchObject({legalPolicy:null});
   expect((await b.request('POST','/api/auth/email/consume',{token,confirm:true,acceptedLegalVersion:'stale'})).status).toBe(400);
   expect(success(await b.request('POST','/api/auth/email/consume',{token,confirm:true}))).toMatchObject({user:{id:first.user.id}});
   expect(await h.runtime.store.list('legal-acceptance')).toEqual([historical]);
 }finally{await h.close();}
});
