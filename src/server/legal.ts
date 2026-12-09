import {createHash} from 'node:crypto';
import type {Express} from 'express';
import {LEGAL_VERSION} from '../shared/legal.js';
export const legalDocuments={
 privacy:{title:'Privacy Policy',sections:[
 ['About this policy','This policy describes information processed by the Kanvas application. For questions about your account or data, contact kanvas@open-kanvas.ai.'],
 ['Information you provide','Kanvas stores your account email, display name, optional profile image and contact details, preferences, memberships, invitations, invitation-delivery receipts (recipient hash, request digest, time and status) and your versioned acceptance of these documents. Sessions can contain views, uploaded assets, datasets, drafts, checklists, flashcard responses, interactions and agent guidance that you or authorized participants provide. Do not upload data you are not entitled to share.'],
 ['Authentication and connections','Sign-in uses short-lived email links and browser cookies. Kanvas stores authentication and authorization records, connected browser/window identifiers and connection context. OAuth grants let an agent read or publish only within its granted access. Display pairing is separate from full account sign-in.'],
 ['Operational information','Kanvas records activity and diagnostic metadata for security, troubleshooting and service operation, including operation names, timestamps, outcomes, browser/device context and bounded client error diagnostics. Some connection context can be derived from network addresses. Tool-call logs do not intentionally store full operation arguments or results, but published content and submitted feedback may contain personal information.'],
 ['How information is used and shared','Information is used to authenticate you, deliver content to authorized displays, collaborate, send requested sign-in or invitation email, and operate the service. People with session access can see shared session content; public sharing makes the selected content publicly accessible. Installed agent clients and optional external content providers process information under their own policies. Email is delivered through the configured email provider. Optional browser push requires enrollment and uses the browser push service.'],
 ['Browser storage and external content','Cookies and browser storage support sign-in, device/window identity, preferences and application caching. Published external images, maps, video or embedded pages may connect your browser to their providers. Kanvas does not need advertising cookies to provide its core service.'],
 ['Retention and your choices','Records remain for service operation and continuity until removed under the available deletion or administrative processes. Archiving or ending a session is not deletion; retained history and backups may still contain its data. Retention differs by record type, and no universal deletion deadline is promised here. You can manage access, revoke browser sessions or agent grants, and contact us to request account/data access, correction or deletion. Legal or security obligations and backup restoration may affect removal.'],
 ['Security and updates','Access controls and protected authentication are used, but no online service can promise absolute security. Material policy updates receive a new acceptance version.']
 ]},
 terms:{title:'Terms of Use',sections:[
 ['Using Kanvas','Kanvas is a visual workspace controlled by you and authorized agent clients. By confirming sign-in with acceptance, you agree to these Terms and acknowledge the Privacy Policy. Contact kanvas@open-kanvas.ai with service questions.'],
 ['Your account and permissions','Keep access to your email and connected clients secure. Grant access only to people, browsers and agents you trust. You are responsible for activity you authorize and for reviewing consequential actions. Remote browser logout does not revoke independent OAuth grants or display pairings.'],
 ['Your content','You retain rights in your content. You authorize the service to store, process and display it as needed to provide the features you request and the sharing permissions you set. Only submit material you have the right to use. Do not publish confidential or personal information to a public session without appropriate permission.'],
 ['Acceptable use','Do not use the service for unlawful activity, harassment, unauthorized access, malicious content, spam or unsolicited bulk invitations. Do not circumvent limits or security controls. Access may be restricted to protect the service or other users.'],
 ['Agents and external services','Agent output may be inaccurate. Verify important information and actions. Editable agent guidance is user/workspace data, not a grant of authority or an override of your agent host rules. External services and content are governed by their own terms; availability is not guaranteed by Kanvas.'],
 ['Availability and responsibility','Features and limits may change. The service is provided as available without a promise of uninterrupted operation, fitness for a particular purpose or error-free content. Keep independent copies of important data. Nothing in these Terms excludes rights or liabilities that applicable law does not permit to be excluded.'],
 ['Ending use and changes','You may stop using the service and request account/data deletion through the contact above. Ending or archiving a session does not itself erase retained content or backups. Updated Terms receive a new acceptance version.']
 ]}
};
export const LEGAL_DOCUMENT_HASH=createHash('sha256').update(JSON.stringify(legalDocuments)).digest('hex');
// This proposed revision is never accepted during OAuth or screen sign-in.
const REVIEW_VERSION = '2026-12-09-draft';
const reviewPrivacy = {
 ...legalDocuments.privacy,
 sections: legalDocuments.privacy.sections.map(([title, text]) => {
  if (title === 'How information is used and shared') return [title, text.replace('Email is delivered through the configured email provider.', 'Kanvas hosts its application and database on servers supplied by Hetzner Online GmbH (hetzner.com) in the EU/EEA. Resend (resend.com) delivers sign-in and invitation emails.')];
  if (title === 'Retention and your choices') return [title, 'Proposed retention: keep account and session content while the account is active, then delete it after 24 months of inactivity. Complete deletion requests within 90 days. Backup copies may take longer; the maximum retention period has not yet been decided. Keep logs and diagnostics for 24 months. Archiving or ending a session is not deletion. You can manage access, revoke browser sessions or agent grants, and contact us to request account/data access, correction or deletion. Legal or security obligations and backup restoration may affect removal.'];
  return [title, text];
 })
};
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function page(document: typeof legalDocuments.privacy, version: string, review = false) {
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${document.title} · Kanvas</title><style>body{font:18px/1.65 system-ui;max-width:800px;margin:40px auto;padding:0 24px}h1,h2{line-height:1.25}a{color:#176445}</style></head><body><a href="/">Kanvas</a><main><h1>${document.title}</h1>${review ? '<p><strong>REVIEW DRAFT — not in effect.</strong> Proposed changes for owner review; the <a href="/legal/privacy">current Privacy Policy</a> still applies.</p>' : ''}<p>Version ${version}</p>${document.sections.map(([title,text])=>`<h2>${escape(title)}</h2><p>${escape(text)}</p>`).join('')}</main><nav><a href="/legal/privacy">Privacy Policy</a> · <a href="/legal/terms">Terms of Use</a></nav></body></html>`;
}
export function mountLegal(app:Express, publicUrl:string){
 for(const [key,document] of Object.entries(legalDocuments))app.get(['/legal/'+key, '/legal/'+LEGAL_VERSION+'/'+key],(_req,res)=>{
  res.set('Cache-Control','no-cache').type('html').send(page(document, LEGAL_VERSION));
 });
 // The configured deployment origin, not the request's Host header, enables preview.
 if (new URL(publicUrl).origin === 'https://dev.kanvas.host') app.get('/legal/'+REVIEW_VERSION+'/privacy', (_req,res)=>{
  res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex'}).type('html').send(page(reviewPrivacy, REVIEW_VERSION, true));
 });
}
