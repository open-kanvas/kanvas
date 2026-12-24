import type {TemplateData} from '../../shared/template-data';
import type {RendererProps} from './Renderer';
import './knitting.css';

/** One knit stitch: two slanted halves that meet in a V. */
const stitch = (x: number, y: number) =>
  `M${x + .04} ${y}l.44 .42v.78l-.44-.42zM${x + .96} ${y}l-.44 .42v.78l.44-.42z`;

/** "rrwr" becomes 2 red, 1 white, 1 red: what your hands need to know. */
const runs = (row: string) => [...row.matchAll(/(.)\1*/g)].map(m => [m[1], m[0].length] as const);

export function KnittingRenderer({view}: RendererProps) {
  const {name, rows, colours, row} = view.data as TemplateData<'knitting'>;
  const wide = Math.max(...rows.map(r => r.length)), at = rows.length - Math.min(row, rows.length);
  return <figure className="knitting">
    <svg viewBox={`-.6 -.4 ${wide + 1.2} ${rows.length + 1.2}`} role="img" aria-label={name}>
      {rows.map((stitches, y) => <g key={y} className={y === at ? 'now' : y > at ? 'done' : 'next'}>
        {[...stitches].map((s, x) => <path key={x} d={stitch(x, y)} fill={colours[s] ?? 'none'}/>)}
      </g>)}
      <rect className="cursor" x={-.4} y={at - .2} width={wide + .8} height={1.6} rx={.3}/>
    </svg>
    <figcaption>
      <span>{name}</span>
      <strong>Row {rows.length - at}</strong><small>of {rows.length}</small>
      <ol>{runs(rows[at]).map(([s, n], i) => <li key={i} style={{background: colours[s]}}>{n}</li>)}</ol>
    </figcaption>
  </figure>;
}
