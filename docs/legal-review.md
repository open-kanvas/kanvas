# Policy links and acceptance records

Set KANVAS_PRIVACY_URL and/or KANVAS_TERMS_URL to show your own links in email sign-in and connector confirmation. Each setting is independent; Kanvas neither serves nor checks these documents. Check that the links work when publishing them.

Optionally set KANVAS_POLICY_VERSION (for example, 2026-12-09) to record which version an account accepts. Email sign-in has an optional checkbox. On standard connector confirmation, the notice beside the confirmation button explains acceptance. Each challenge carries the settings it was issued with: changing settings does not require an open sign-in or connection to restart. With no version or no acceptance, no receipt is written.

The first receipt for an account and version is retained. A receipt includes the version, links, time and method; if storing it fails, the sign-in or connection still completes. Existing records, sessions and grants are not migrated. These settings and receipts never determine whether Kanvas starts or who may sign in or use it.
