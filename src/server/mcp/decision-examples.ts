/** Inert syntax examples, never live authority, identifiers or user decisions. */
const sessionId='session-id',itemId='item-id',requestId='request-id';
export const decisionExamples:Readonly<Record<string,readonly Record<string,unknown>[]>>={
 show:[{sessionId,displayId:'display-id',durationMs:120000},{sessionId,displayId:'display-id',durationMs:null}],
 create:[{sessionId,requestId,kind:'decision',title:'Choose a supplied option',options:['A','B']}],
 read:[{sessionId}],
 answer:[{sessionId,itemId,requestId,expectedRevision:0,outcome:'answered',value:'A'}],
 withdraw:[{sessionId,itemId,requestId,expectedRevision:0}],
 checkpoint:[{sessionId,itemId,requestId}],
 'policy.grant':[{sessionId,keyId:'key-id',policyId:'policy-id',mayAnswer:false}],
 'policy.save':[{name:'Example policy',rules:'Owner-supplied rules',settings:{}}],
 'settings.read':[{}],
 'settings.update':[{settings:{decisionSeconds:300}}],
};
