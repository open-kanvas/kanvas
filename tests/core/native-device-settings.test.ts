import {afterEach,expect,it} from 'vitest';
import {generateKeyPairSync} from 'node:crypto';
import {startHarness,success,type Harness} from './harness';
import {hash} from '../../src/server/auth';
let h:Harness;afterEach(async()=>h?.close());
it('owner agent settings use native TV identity without widening browser device commands',async()=>{
 h=await startHarness();const owner=await h.account(),other=await h.account();const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'});const d=success(await owner.request<any>('POST','/api/native/enroll',{publicKey:k.publicKey.export({format:'der',type:'spki'}).toString('base64'),type:'tv',name:'Room TV',installationId:crypto.randomUUID(),confirm:true}));
 const p={userId:owner.user!.id,browserId:hash(owner.cookies.get('kanvas')!)};
 const result=await h.runtime.service.devices.rename(p,{nativeDeviceId:d.deviceId,bootEnabled:true});expect(result.bootEnabled).toBe(true);
 const listed=await h.runtime.service.devices.list(p);expect(listed.nativeInstallations).toEqual([expect.objectContaining({nativeDeviceId:d.deviceId,bootEnabled:true})]);
 await expect(h.runtime.service.devices.rename({userId:other.user!.id,browserId:hash(other.cookies.get('kanvas')!)},{nativeDeviceId:d.deviceId,bootEnabled:false})).rejects.toThrow();
 await expect(h.runtime.service.devices.rename(p,{nativeDeviceId:d.deviceId,bootEnabled:false,name:'bad'})).rejects.toThrow();
 await expect(h.runtime.service.devices.rename(p,{nativeDeviceId:d.deviceId,deviceId:'browser',bootEnabled:false})).rejects.toThrow();
 await expect(h.runtime.service.devices.rename({userId:p.userId,nativeDeviceId:d.deviceId,nativeViewOnly:true,nativeViewExpiresAt:Date.now()+60000},{nativeDeviceId:d.deviceId,bootEnabled:false})).rejects.toThrow();
});
