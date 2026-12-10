export const testPolicy = {privacyUrl:'https://operator.example/privacy', termsUrl:'https://operator.example/terms', version:'2026-10-14'};

import type {LegalPolicy} from '../../src/shared/legal';
export const policyCases: {name:string;policy:Partial<LegalPolicy>|null}[] = [
  {name:'unset',policy:null},
  {name:'privacy only',policy:{privacyUrl:testPolicy.privacyUrl}},
  {name:'version only',policy:{version:'\u00a0'}},
  {name:'malformed',policy:{termsUrl:'not a URL ',privacyUrl:'\u00a0broken link',version:' v:1/\u00a0'}},
];
