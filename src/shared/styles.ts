export const STYLE_PRESETS = [
  { id: 'neutral', name: 'Neutral', accent: '#a1a1aa' },
  { id: 'lime', name: 'Lime', accent: '#a3e635' },
  { id: 'ocean', name: 'Ocean', accent: '#38bdf8' },
  { id: 'iris', name: 'Iris', accent: '#a78bfa' },
  { id: 'ember', name: 'Ember', accent: '#fb923c' },
  { id: 'rose', name: 'Rose', accent: '#fb7185' },
  { id: 'sage', name: 'Sage', accent: '#86b89d' },
  { id: 'sand', name: 'Sand', accent: '#d6b88a' },
  { id: 'red', name: 'Red', accent: '#ef4444' },
  { id: 'amber', name: 'Amber', accent: '#facc15' },
  { id: 'teal', name: 'Teal', accent: '#14b8a6' },
  { id: 'forest', name: 'Forest', accent: '#166534' },
  { id: 'blue', name: 'Deep blue', accent: '#1e40af' },
  { id: 'magenta', name: 'Magenta', accent: '#d946ef' },
  { id: 'slate', name: 'Slate', accent: '#334155' },
  { id: 'cocoa', name: 'Cocoa', accent: '#783f24' },
] as const;

/** Black or white chosen by WCAG relative luminance, not perceived brightness. */
export function colorInk(hex:string): '#000000'|'#ffffff' {
  const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const luminance=channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
  return (luminance+.05)/.05>=1.05/(luminance+.05)?'#000000':'#ffffff';
}
