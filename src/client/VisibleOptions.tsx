import type { CSSProperties } from 'react';
import { colorInk } from '../shared/styles';
/** Native buttons retain keyboard/remote activation without a second radio glyph. */
export function VisibleOptions({label,value,options,onChange,disabled=false,defaultValue,colors,visual,hideLabel=false}:{label:string;value:string;options:readonly (readonly [string,string])[];onChange:(value:string)=>void;disabled?:boolean;defaultValue?:string;colors?:Record<string,string>;visual?:'color'|'theme';hideLabel?:boolean}) {
 return <fieldset className={'visible-options'+(visual?' visual-options visual-'+visual:'')} data-setting={label} disabled={disabled}><legend className={hideLabel?'sr-only':undefined}>{label}</legend><div>{options.map(([id,text])=><button type="button" key={id} className={value===id?'selected':''} aria-pressed={value===id} data-option={id} style={colors?.[id]?{backgroundColor:colors[id],color:colorInk(colors[id])} as CSSProperties:undefined} onClick={()=>onChange(id)}><span>{text}{id===defaultValue?' (default)':''}</span></button>)}</div></fieldset>;
}
