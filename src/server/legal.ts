import type { LegalPolicy } from '../shared/legal.js';

function publicPolicyUrl(value: string): string {
  // Only links for navigation. Never fetch remote policy contents on the server.
  const address = URL.canParse(value) ? new URL(value) : null;
  if (!address || !/^https:\/\/[^/]/i.test(value) || /[\\\s\x00-\x1f\x7f]/.test(value) || address.username || address.password || value.length > 2048)
    throw new Error('Policy addresses must be absolute HTTPS URLs without credentials.');
  return address.href;
}

export function configuredPolicy({privacyUrl, termsUrl, version}: Partial<LegalPolicy> = {}): LegalPolicy | null {
  if (!privacyUrl && !termsUrl && !version) return null;
  if (!privacyUrl || !termsUrl || !version || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(version))
    throw new Error('Set KANVAS_PRIVACY_URL, KANVAS_TERMS_URL and a valid KANVAS_POLICY_VERSION together.');
  return {privacyUrl: publicPolicyUrl(privacyUrl), termsUrl: publicPolicyUrl(termsUrl), version};
}
