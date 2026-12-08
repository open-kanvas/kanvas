import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';

const readme = readFileSync('README.md', 'utf8');
const gridPlaceholder = '<<SCREENSHOT GRID GOES HERE, see the specification below>>';
const images = [
  ['001', 'Choropleth'], ['008', 'Data charts'], ['024', 'Code'], ['033', 'Checklist'], ['035', 'Calendar'],
  ['040', 'Signage'], ['048', 'Weather'], ['067', 'Flashcards'], ['096', 'Presentations'], ['102', 'Kiosk'],
];

describe('owner README', () => {
  it('preserves owner text with exact previously merged connector-policy amendments', () => {
    // Verbatim marker content from the approved owner report, not a rewritten summary.
    const original = readFileSync('tests/fixtures/owner-readme.md', 'utf8');
    const addresses: Record<string, string> = {
      SITE: 'https://open-kanvas.ai', GALLERY: 'https://open-kanvas.ai/#gallery',
      HOST: 'https://kanvas.host', MCP: 'https://kanvas.host/mcp',
    };
    const expected = original.replace(/\{(SITE|GALLERY|HOST|MCP)\}/g, (_, name: string) => addresses[name])
      // Pinned upstream 515b991 connector-policy amendments; preserve every other owner byte.
      .replace('- Four MCP tools, '+String.fromCharCode(96)+'kanvas_discover'+String.fromCharCode(96)+', '+String.fromCharCode(96)+'kanvas_operate'+String.fromCharCode(96)+', '+String.fromCharCode(96)+'kanvas_delete'+String.fromCharCode(96)+' and '+String.fromCharCode(96)+'kanvas_share'+String.fromCharCode(96)+', that expose 200+ operations', '- Four MCP tools: '+String.fromCharCode(96)+'kanvas_discover'+String.fromCharCode(96)+' for documentation, '+String.fromCharCode(96)+'kanvas_operate'+String.fromCharCode(96)+' for reads and everyday work, '+String.fromCharCode(96)+'kanvas_delete'+String.fromCharCode(96)+' for removal, and '+String.fromCharCode(96)+'kanvas_share'+String.fromCharCode(96)+' for access and sharing, exposing 200+ operations')
      .replace('The hosted version is free to try.', 'See the [connector setup and permission guide](docs/integration/connector-setup.md) for the four-tool interface.\n\nThe hosted version is free to try.');
    expect(readme.match(/<table>[\s\S]*?<\/table>/g)).toHaveLength(1);
    expect(readme.replace(/<table>[\s\S]*?<\/table>/, gridPlaceholder)).toBe(expected);
    expect(readme).not.toMatch(/\{(?:SITE|GALLERY|HOST|MCP)\}|=====BEGIN|=====END|<<SCREENSHOT/);
  });

  it('shows two rows of five linked thumbnails with only the exact captions in order', () => {
    const table = readme.match(/<table>([\s\S]*?)<\/table>/)![1];
    const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
    expect(rows).toHaveLength(2);
    const cells = rows.flatMap(row => {
      const entries = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)];
      expect(entries).toHaveLength(5);
      return entries.map(entry => entry[1]);
    });
    for (const [index, cell] of cells.entries()) {
      const [id, caption] = images[index];
      expect(cell).toMatch(new RegExp('^<a href="docs/images/' + id + '\\.png"><img src="docs/images/thumbs/' + id + '\\.webp" alt="[^"]+" width="160"></a><br>' + caption + '$'));
      const alt = cell.match(/alt="([^"]+)"/)![1];
      expect(alt.length).toBeLessThanOrEqual(60);
      expect(cell).not.toContain('title=');
      expect(existsSync('docs/images/' + id + '.png')).toBe(true);
      expect(existsSync('docs/images/thumbs/' + id + '.webp')).toBe(true);
    }
    expect(readme).not.toMatch(/docs\/images\/(052|054)\./);
  });

  it('retains every screenshot and preview byte from the pinned website main source', () => {
    const manifest = JSON.parse(readFileSync('tests/fixtures/readme-images.json', 'utf8'));
    expect(manifest.repository).toBe('open-kanvas/kanvas-website');
    expect(manifest.commit).toBe('63947fa2324b9e7219be21ff73d36878ad1febd1');
    expect(manifest.assets).toHaveLength(20);
    expect(manifest.assets.map((asset: {path: string}) => asset.path)).toEqual(images.flatMap(([id]) => ['docs/images/' + id + '.png', 'docs/images/thumbs/' + id + '.webp']));
    for (const asset of manifest.assets) {
      const bytes = readFileSync(asset.path);
      expect(bytes.length, asset.path).toBe(asset.bytes);
      expect(createHash('sha256').update(bytes).digest('hex'), asset.path).toBe(asset.sha256);
    }
  });

  it('resolves all local Markdown and HTML links without changing owner destinations', () => {
    const links = [...readme.matchAll(/\]\(([^)]+)\)/g), ...readme.matchAll(/(?:href|src)="([^"]+)"/g)].map(match => match[1]);
    for (const link of links) {
      if (/^(https:|mailto:)/.test(link)) continue;
      expect(existsSync(resolve(link)), link).toBe(true);
    }
    expect(links.filter(link => link === 'https://open-kanvas.ai/#gallery')).toHaveLength(1);
  });
});
