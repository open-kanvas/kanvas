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
      // Pinned upstream 515b991 connector-policy amendment. Preserve every other owner byte.
      .replace('- Four MCP tools, `kanvas_discover`, `kanvas_operate`, `kanvas_delete` and `kanvas_share`, that expose 200+ operations', '- Four MCP tools: `kanvas_discover` for documentation, `kanvas_operate` for reads and everyday work, `kanvas_delete` for removal, and `kanvas_share` for access and sharing, exposing 200+ operations');
    // The screenshot grid, then the two videos the owner added on 30 December 2026.
    const tables = readme.match(/<table>[\s\S]*?<\/table>/g)!;
    expect(tables).toHaveLength(2);
    expect(readme.replace(`${tables[1]}\n\n`, '').replace(tables[0], gridPlaceholder)).toBe(expected);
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

  it('shows the two videos below the screenshots, each a still that opens the film on the website', () => {
    const table = readme.match(/<table>[\s\S]*?<\/table>/g)![1];
    expect(readme.indexOf(table)).toBeLessThan(readme.indexOf('## Features'));
    const cells = [...table.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(match => match[1]);
    expect(cells).toEqual([
      ['kanvas-open-source', 'open-source', 'Kanvas is open source'],
      ['kanvas-explained-3-forty-lines', 'forty-lines', 'Kanvas in forty lines'],
    ].map(([film, still, title]) => `<a href="https://open-kanvas.ai/assets/videos/${film}.mp4"><img src="docs/images/videos/${still}.svg" alt="Video: ${title}" width="430"></a><br>${title}`));
    for (const still of ['open-source', 'forty-lines']) {
      const svg = readFileSync(`docs/images/videos/${still}.svg`, 'utf8');
      // GitHub shows these as plain pictures: no scripts, fonts or anything fetched from elsewhere.
      expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 960 540"/);
      expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/<script|<text|font-family|https?:|data:|url\((?!#)/);
    }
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
