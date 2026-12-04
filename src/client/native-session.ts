import {api,authGeneration} from './api';
import {getNativeCapabilities,nativeCall,type NativeCapabilities} from './native-bridge';
export interface NativeAuth {user:{id:string}|null;loading:boolean;browserSessionId?:string;viewOnly?:boolean;nativeViewOnly?:boolean;captureOnly?:boolean;receiverDeviceId?:string}
export const fullNativeAccount=(auth:NativeAuth)=>!!auth.user&&!auth.loading&&!auth.viewOnly&&!auth.nativeViewOnly&&!auth.captureOnly&&!auth.receiverDeviceId;
// Serialize local mutations across StrictMode cleanup and account switches.
// Aborted HTTP requests may reach the server, but their results never bind.
let lifecycle:Promise<unknown>=Promise.resolve();
export function attachNativeSession(auth:NativeAuth,signal:AbortSignal):Promise<NativeCapabilities|undefined>{
 const generation=authGeneration();
 const current=()=>!signal.aborted&&generation===authGeneration();
 const operation=lifecycle.catch(()=>{}).then(async()=>{
  if(!current()||auth.loading)return;
  const native=await getNativeCapabilities();if(!native||!current())return;
  if(!fullNativeAccount(auth)){await nativeCall('forget-binding');return;}
  const result=await api<{deviceId:string}>('/api/native/enroll',{method:'POST',signal,body:{publicKey:native.publicKey,type:native.platform,name:native.appName,installationId:native.installationId,model:native.model,confirm:true}});
  if(!current())return;
  await nativeCall('bind',{deviceId:result.deviceId});
  if(!current()){await nativeCall('forget-binding');return;}
  // Prove the key under the actual cookie now; copied metadata cannot revoke.
  try{await nativeCall('settings');}catch(error){await nativeCall('forget-binding');throw error;}
  if(!current()){await nativeCall('forget-binding');return;}
  return {...native,deviceId:result.deviceId};
 });
 lifecycle=operation;return operation;
}
