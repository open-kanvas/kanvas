import {describe,it,expect} from 'vitest';
import {opaqueBackground} from '../../src/client/native-appearance';
describe('native opaque appearance protocol',()=>{
 it('uses the painted opaque RGB colour',()=>{expect(opaqueBackground('rgb(249, 249, 249)')).toBe('#f9f9f9');expect(opaqueBackground('rgba(0, 0, 0, 1)')).toBe('#000000');});
 it('does not treat transparent or non-RGB content as native authority',()=>{for(const value of ['rgba(0, 0, 0, 0)','rgb(999, 1, 2)','url(https://example.com)','transparent'])expect(opaqueBackground(value)).toBeUndefined();});
});
