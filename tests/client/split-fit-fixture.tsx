import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowsingProvider} from '../../src/client/renderers/Navigation';
import {Renderer} from '../../src/client/renderers/Renderer';
import '../../src/client/styles.css';
export function mount(){document.body.innerHTML='<main class="viewer-shell theme-dark" id="fixture"></main>';const root=createRoot(document.getElementById('fixture')!);return (view:any)=>root.render(<BrowsingProvider view={view} sessionId="fixture" displayId="display" revision={1} enabled local><Renderer view={view} onReady={()=>{(window as any).ready=((window as any).ready||0)+1;}} config={{theme:'dark',accent:'#4488cc'}}/></BrowsingProvider>);}
