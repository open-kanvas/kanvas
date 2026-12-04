import {it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FirstViewPreview} from '../../src/client/FirstViewPreview';
import {DEFAULT_CONFIG} from '../../src/shared/preferences';

it('labels only a true null first view as no content, not an unmounted preview',()=>{
 const render=(view:any)=>renderToStaticMarkup(<FirstViewPreview view={view} config={DEFAULT_CONFIG} width={893} height={416}/>);
 expect(render(null)).toContain('No content yet');
 expect(render({version:1,template:'fact',data:{text:'Retained content'}})).not.toContain('No content yet');
 expect(render({version:1,template:'video',data:{}})).not.toContain('No content yet');
});
