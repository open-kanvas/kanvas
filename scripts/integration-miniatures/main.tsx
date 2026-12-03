import {Component, useLayoutEffect, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {FirstViewPreview} from '../../src/client/FirstViewPreview';
import {DEFAULT_CONFIG} from '../../src/shared/preferences';
import {validateView} from '../../src/shared/view-schemas';
import type {ViewSpec} from '../../src/shared/types';
import '../../src/client/styles.css';
import '../../src/client/overview.css';
import './surface.css';

declare global {interface Window {miniatureHarness: {render:(view:unknown,key:string)=>void;state:{key:string;committed:boolean;error?:string}}}}
const root=createRoot(document.getElementById('root')!);
const state={key:'',committed:false,error:undefined as string|undefined};
class Boundary extends Component<{children:ReactNode},{error?:string}>{
 state:{error?:string}={};
 static getDerivedStateFromError(error:unknown){return {error:String(error)};}
 componentDidCatch(error:unknown){state.error=String(error);}
 render(){return this.state.error?<p data-harness-error>{this.state.error}</p>:this.props.children;}
}
function Fixture({view}:{view:ViewSpec}){
 useLayoutEffect(()=>{state.committed=true;},[]);
 return <main className={`viewer-shell theme-${DEFAULT_CONFIG.theme} style-${DEFAULT_CONFIG.style}`}><article className="overview-session fixture-card"><FirstViewPreview view={view} config={DEFAULT_CONFIG} width={1280} height={720}/><header><h2>{view.template}</h2><p>First retained view · real root component · default config</p></header></article></main>;
}
window.miniatureHarness={state,render(input,key){state.key=key;state.committed=false;state.error=undefined;try{const view=validateView(input);root.render(<Boundary key={key}><Fixture view={view}/></Boundary>);}catch(error){state.error=String(error);}}};
