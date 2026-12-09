# Configure policy acceptance

Sign-in and connector consent can link to documents published by the operator. The application does not serve policy documents. Leave all three environment variables unset (or empty) for no links, no policy prompt, and no new acceptance records. To enable acceptance, set all three before starting the application:

| Setting | Value |
| --- | --- |
| KANVAS_PRIVACY_URL | Public, absolute HTTPS URL of the privacy policy |
| KANVAS_TERMS_URL | Public, absolute HTTPS URL of the terms of use |
| KANVAS_POLICY_VERSION | Unique identifier for this pair of documents, e.g. 2026-12-09 |

URLs cannot contain credentials. Use 1–80 ASCII letters, digits, periods, underscores or hyphens for the version, beginning with a letter or digit. Partial or invalid configuration prevents startup. Publish and verify both pages **before** enabling the settings. Keep an immutable copy of each document at the policy publisher and choose a new version whenever either document changes; the application does not retrieve or hash external documents.

When configured, ordinary email confirmation requires a checkbox. Standard connector authorization shows the terms beside Continue with email and again beside Confirm email and connect. Device approval and code checks are independent of legal configuration. Confirming records the first acceptance per account and version, including time, method and policy URLs, in the same transaction as consuming the single-use email link. No schema migration, historical record update, or change to existing sessions or grants is required. After changing the version, reload any already-open confirmation page to review the new links before retrying.
