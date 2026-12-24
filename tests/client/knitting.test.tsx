import {expect, test} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {Renderer} from '../../src/client/renderers/Renderer';
import {validateView} from '../../src/shared/view-schemas';

const chart = {name: 'Check', rows: ['rrwr', 'wwww', 'r.rw'], colours: {r: '#b3262b', w: '#f3ead9'}, row: 1};
const render = (data: object) => renderToStaticMarkup(<Renderer view={validateView({version: 1, template: 'knitting', data: {...chart, ...data}})}/>);
const counts = (html: string) => [...html.matchAll(/<li style="background:(#\w+)">(\d+)<\/li>/g)].map(m => [m[1], Number(m[2])]);

test('row 1 is the bottom of the chart, and its stitches are counted colour by colour', () => {
  const html = render({row: 3});
  expect(html).toContain('<strong>Row 3</strong><small>of 3</small>');
  expect(counts(html)).toEqual([['#b3262b', 2], ['#f3ead9', 1], ['#b3262b', 1]]);
  expect(render({row: 1})).toContain('<strong>Row 1</strong>');
});

test('draws every supplied stitch as is, and leaves a character without a colour empty', () => {
  const fills = [...render({}).matchAll(/<path d="[^"]+" fill="([^"]+)"/g)].map(m => m[1]);
  expect(fills).toHaveLength(12);
  expect(fills.slice(8)).toEqual(['#b3262b', 'none', '#b3262b', '#f3ead9']);
});

test('a row beyond the chart highlights the last one', () => expect(render({row: 9})).toContain('<strong>Row 3</strong>'));

test('refuses a colour that is not a plain hex value', () => {
  expect(() => render({colours: {r: 'url(javascript:alert(1))'}})).toThrow();
});
