import {describe,it,expect,vi} from 'vitest';
import {nativeCall} from '../../src/client/native-bridge';
describe('native bridge',()=>{
 it('rejects browser without native bridge',async()=>{vi.stubGlobal('window',{top:null});await expect(nativeCall('capabilities')).rejects.toThrow('Native app unavailable');vi.unstubAllGlobals();});
 it('correlates replies without exposing credentials',async()=>{const bridge={onmessage:null as any,postMessage:vi.fn()},w:any={KanvasNative:bridge};w.top=w;vi.stubGlobal('window',w);const result=nativeCall('capabilities');const request=JSON.parse(bridge.postMessage.mock.calls[0][0]);expect(request.type).toBe('capabilities');expect(request.payload).toEqual({});bridge.onmessage({data:JSON.stringify({id:request.id,result:{platform:'phone'}})});await expect(result).resolves.toEqual({platform:'phone'});vi.unstubAllGlobals();});
 it('does not allow bridge use from a child frame',async()=>{const bridge={postMessage:vi.fn()},w:any={KanvasNative:bridge,top:{}};vi.stubGlobal('window',w);await expect(nativeCall('bind',{deviceId:'other'})).rejects.toThrow();expect(bridge.postMessage).not.toHaveBeenCalled();vi.unstubAllGlobals();});
});
