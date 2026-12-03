import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {Renderer} from '../../src/client/renderers/Renderer';
import {validateView} from '../../src/shared/view-schemas';
import {liveSurfaceOptions} from '../../src/shared/live-surface';
import {type ViewSpec} from '../../src/shared/types';
const view:ViewSpec={version:1,template:'document',title:'Document title',data:{text:'Exact content',page:7,context:'Context'}};
const config={theme:'dark' as const,accent:'#38bdf8',showTitle:true,showCaption:true,showControls:true};
describe('inherited rendering preferences',()=>{
 it('renders captions and controls from config and honors stored false without changing the view',()=>{
  const original=structuredClone(view),render=(v:ViewSpec)=>renderToStaticMarkup(<Renderer view={v} config={config}/>);
  expect(render(view)).toContain('Page 7');expect(render(view)).toContain('More context');expect(render(view)).toContain('<h1>Document title</h1>');
  const html=render({...view,showTitle:false,showCaption:false,showControls:false});expect(html).not.toContain('Page 7');expect(html).not.toContain('More context');expect(html).not.toContain('<h1>');expect(html).toContain('Exact content');expect(view).toEqual(original);
 });
 it('passes config through decks, leaves leaf overrides authoritative and never uses deck title as slide title',()=>{
  const deck:ViewSpec={version:1,template:'presentation',title:'Deck title',data:{slides:[view]}};
  const html=renderToStaticMarkup(<Renderer view={deck} config={config}/>);expect(html.match(/<h1>Deck title<\/h1>/g)).toHaveLength(1);expect(html).toContain('<h1>Document title</h1>');expect(html).toContain('Page 7');
  expect(liveSurfaceOptions({...view,showTitle:false,showCaption:false,showControls:false},{...deck,showTitle:true,showCaption:true,showControls:true},config)).toEqual({showTitle:false,showCaption:false,showControls:false});
 });
 it('lets per-image legacy explicit flags override inherited gallery preferences',()=>{
  const gallery=validateView({version:1,template:'image-gallery',data:{images:[{url:'https://example.com/one.png',title:'Inherited image',caption:'Inherited caption'},{url:'https://example.com/two.png',title:'Hidden image',caption:'Hidden caption',showTitle:false,showCaption:false}]}});
  const html=renderToStaticMarkup(<Renderer view={gallery} config={config}/>);expect(html).toContain('<h2>Inherited image</h2>');expect(html).toContain('<p>Inherited caption</p>');expect(html).not.toContain('<h2>Hidden image</h2>');expect(html).not.toContain('<p>Hidden caption</p>');expect((gallery.data.images as any[])[0].showTitle).toBeUndefined();expect((gallery.data.images as any[])[1].showTitle).toBe(false);
 });
});
