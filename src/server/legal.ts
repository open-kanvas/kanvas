import type { LegalPolicy } from '../shared/legal.js';

/** Operator-supplied display metadata, never authentication configuration. */
export function configuredPolicy({privacyUrl = '', termsUrl = '', version = ''}: Partial<LegalPolicy> = {}): LegalPolicy | null {
  return privacyUrl || termsUrl || version ? {privacyUrl, termsUrl, version} : null;
}
