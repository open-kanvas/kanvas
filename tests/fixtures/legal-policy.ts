export const testPolicy = {privacyUrl:'https://operator.example/privacy', termsUrl:'https://operator.example/terms', version:'2026-10-14'};

import {randomBytes} from 'node:crypto';
import type {LegalPolicy} from '../../src/shared/legal';
export const policyCases: {name:string;policy:Partial<LegalPolicy>|null}[] = [
  {name:'unset',policy:null},
  {name:'all empty',policy:{termsUrl:'',privacyUrl:'',version:''}},
  {name:'terms only',policy:{termsUrl:testPolicy.termsUrl}},
  {name:'links only',policy:{termsUrl:testPolicy.termsUrl,privacyUrl:testPolicy.privacyUrl}},
  {name:'terms and version',policy:{termsUrl:testPolicy.termsUrl,version:testPolicy.version}},
  {name:'privacy and version',policy:{privacyUrl:testPolicy.privacyUrl,version:testPolicy.version}},
  {name:'full',policy:testPolicy},
  {name:'long version',policy:{version:randomBytes(6144).toString('hex')}},
  {name:'privacy only',policy:{privacyUrl:testPolicy.privacyUrl}},
  {name:'version only',policy:{version:'\u00a0'}},
  {name:'malformed',policy:{termsUrl:'not a URL ',privacyUrl:'\u00a0broken link',version:' v:1/\u00a0'}},
];
