import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {VISION} from '../../src/shared/vision';
describe('authoritative working-draft vision',()=>{
 it('keeps all five levels in order including the repeated sentence',()=>{
 expect(VISION).toEqual(['Frictionless','Frictionless interface','Frictionless interface for AI','The best interface is no interface at all. Until we get there, there is Kanvas.','Nothing should stand between you and what you want to get done. The best interface is no interface at all. Just the right thing, at just the right moment. Always reducing the distance between intention and result. Minimal interface. Frictionless.']);
 const readme=readFileSync('README.md','utf8');let last=-1;for(const line of VISION){const next=readme.indexOf(line,last+1);expect(next).toBeGreaterThan(last);last=next;}expect(last).toBeLessThan(readme.indexOf("Kanvas is your agent's screen:"));
 expect(readFileSync('CONTRIBUTING.md','utf8')).toContain('(src/shared/vision.ts)');
 });
});
