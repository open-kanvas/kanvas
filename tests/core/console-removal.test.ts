import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,expect,it} from 'vitest';
import {startHarness,success,type Harness} from './harness';
let h:Harness|undefined,directory:string|undefined;
afterEach(async()=>{await h?.close();h=undefined;if(directory)await rm(directory,{recursive:true,force:true});directory=undefined;});
async function start(){directory=await mkdtemp(join(tmpdir(),'kanvas-console-removal-'));await writeFile(join(directory,'index.html'),'<!doctype html><main id="root">application shell fixture</main>');h=await startHarness({staticDirectory:directory});return h;}
it('returns 404 for all console/admin entry paths without redirecting or serving the SPA',async()=>{
 const runtime=await start(),anonymous=runtime.browser(),owner=await runtime.account();
 for(const browser of [anonymous,owner])for(const path of ['/console','/console/','/console?account=sessions','/console/nested','/admin','/admin/','/admin?session=retained','/admin/nested']){
  const response=await browser.raw(path);expect(response.status,path).toBe(404);expect(response.headers.get('location')).toBeNull();expect(await response.json()).toMatchObject({error:{code:'NOT_FOUND'}});
 }
});
it('keeps root, connector and viewer shells and preserves the same authenticated account across root reload',async()=>{
 const runtime=await start(),owner=await runtime.account(),before=success(await owner.request<any>('GET','/api/auth/me'));
 for(const path of ['/','/?session=retained','/?authorize=synthetic','/connect','/start','/session/synthetic','/view/synthetic/display']){const response=await owner.raw(path);expect(response.status,path).toBe(200);expect(response.headers.get('location')).toBeNull();expect(await response.text()).toContain('application shell fixture');}
 await owner.raw('/');await owner.raw('/');expect(success(await owner.request<any>('GET','/api/auth/me')).user.id).toBe(before.user.id);
 const session=await owner.session('Kept account APIs'),overview=success(await owner.request<any>('GET','/api/start'));
 expect(overview).not.toHaveProperty('consoleUrl');expect(overview).not.toHaveProperty('adminUrl');expect(overview.sessions.find((s:any)=>s.id===session.id).workspaceUrl).toBe(runtime.runtime.service.publicUrl+'/session/'+session.id);
 const discovery=await owner.raw('/.well-known/oauth-authorization-server');expect(discovery.status).toBe(200);expect(await discovery.json()).toHaveProperty('authorization_endpoint');
});
