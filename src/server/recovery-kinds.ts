/** Explicit history allowlist; never credentials, requests or telemetry. */
export const RECOVERY_KINDS = ['decision-settings','decision-policy','preferences','session-config','session-context','group','agent-guidance','agent-guidance-draft','guidance-library'] as const;
