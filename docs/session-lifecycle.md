# Session retirement, home receivers and blank screens

Session retirement uses `kanvas.archive.create` with `{resource:"session",sessionId}`. Retired `kanvas.session.end` is absent from discovery; legacy calls and POST /api/sessions/:id/end receive explicit archive guidance and never mutate the session. Startup converts legacy ended records to archive, preserving their timestamp as legacyEndedAt, retained content, reports and audit rows. Repeated startup does not duplicate migration audit. No deployed database was migrated by this development change.

An authorized full-account viewer returns to root on archive/delete or a missing archived session. Root registers the same tab receiver independently of any session, so a subsequent explicit window command remains available. Scoped screens never gain account-home access. Browser installation privacy lock remains a separate boundary; retirement never locks/unlocks it.

`kanvas.displays.clear` accepts mode `ready` (existing default), `black`, `white` or `empty` (theme background, no content/chrome). Blank modes retain earlier views and their own history position, and restore through display history navigation. This blanks browser/app content, not OS screen or power state. Viewer, kiosk and public paths support it; privacy boundaries still win.

Overview Details is removed, including its preference schema. Older saved showDetails values are ignored. Lists align text left and thumbnails/sharing right. View counts count non-null retained frames across active displays, not slides or blank entries. sessions.list exposes displayCount, viewCount and connectedDeviceCount. Preference revisions are pushed only to owner window receivers; root reloads immediately rather than waiting for polling. Same-root window.overview waits for refreshed root paint.

Validation uses an isolated PostgreSQL cluster/socket/port on the DEV volume, one worker, 1536MiB heap and shared build lock. Component-browser tests use real source renderers/CSS and mocked HTTP/SSE; not native TV/Pixel or deployed-production acceptance.

## Rollout gate

The startup migration is code only until the parent-authorized DEV rollout. Before deploying, retain a database backup and inventory legacy ended session IDs/counts. On first startup, verify migrated count, preserved legacyEndedAt, archived inventory and report/audit access; restart once to verify zero repeat migrations. Restoring an archive remains an explicit owner operation subject to session-slot limits. No worker should run the migration against live DEV/production data.

## Retained history and review boundaries
Archived reports and account audit events remain reviewable under current authorization. Legacy session.log and session-target settings/guidance recovery reads currently require an explicit authorized restore first; archival retains their rows but does not grant ordinary content access. Restore is a separate kanvas_delete operation and must not be performed just to bypass a scope or consent restriction.

Recovery history retains private prior values indefinitely with no automatic pruning. Reads bound rows (default3/max10) and aim for32KB, but one larger authorized record is returned whole;32KB is not a hard byte limit. No target-specific JSON history index is installed in this release. Operators should monitor retention growth and query latency; retention/index redesign requires a separately reviewed migration.
