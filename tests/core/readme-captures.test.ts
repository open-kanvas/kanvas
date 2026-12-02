import {describe,it,expect} from 'vitest';
import {fixtures} from '../../scripts/readme-captures/views';
import {validateView} from '../../src/shared/view-schemas';
describe('README capture fixtures',()=>{
 it('uses eight real, schema-valid local-only examples with balanced themes',()=>{
  expect(Object.keys(fixtures)).toHaveLength(8);const views=Object.values(fixtures).map(validateView);
  expect(views.filter(v=>v.theme==='light')).toHaveLength(4);expect(views.filter(v=>v.theme==='dark')).toHaveLength(4);
  for(const view of views){expect(view.template).not.toBe('html');expect(JSON.stringify(view)).not.toMatch(/https?:|token|@/i);expect(view.showControls).toBe(false);}
 });
});
