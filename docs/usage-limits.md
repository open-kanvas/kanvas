# Database-backed account usage tiers

Quota labels never grant service-administrator authorization, membership or broader access. There is no billing integration, paid checkout or self-service upgrade flow.

## Defaults and resolution

Schema migration 3 creates two ordinary SQL tables in the configured application schema:

- account_tiers(id, session_limit, views_per_session_limit): trial **10 / 100**, early-access **100 / 1000**, paid **unlimited / 1000**, admin (internal quota label) **unlimited / 1000**.
- A compatibility-only **free** row preserves pre-existing free grants at **unlimited / 1000**. Existing account-tier documents remain byte-for-byte unchanged; free is not silently converted to early-access. Do not assign free to new users.
- account_usage_overrides(user_id, session_limit, views_per_session_limit): separate per-user optional values. No row or SQL NULL means inherit that resource's tier default; **-1 explicitly means unlimited**; **0** refuses new allocations; nonnegative integers are finite limits. SQL integer/check/FK constraints reject invalid values and unknown users; finite limits range from 0 to 2147483647.

Tier defaults use SQL NULL for unlimited, never -1. Account assignment remains the existing documents record kind='account-tier', id=userId, value={id,tier}. Missing/malformed/unknown assignments resolve to the database trial row. New tiers are inserted into account_tiers and then assigned by id; no code/redeploy is needed. If no usable trial/default exists, allocation fails rather than silently granting unlimited access. Session and view quota values are read on each operation; KANVAS_MAX_SESSIONS_PER_ACCOUNT and KANVAS_MAX_VIEWS_PER_SESSION no longer configure them. KANVAS_LIMIT_CONTACT still configures contact copy.

Operator example (substitute an already verified user ID; never run from user-supplied SQL):

    INSERT INTO account_usage_overrides(user_id,session_limit,views_per_session_limit)
    VALUES ('verified-user-id',200,NULL)
    ON CONFLICT(user_id) DO UPDATE SET session_limit=EXCLUDED.session_limit;

For multi-statement quota/assignment changes, use a transaction and the same application write advisory lock (pg_advisory_xact_lock(hashtextextended('kanvas:write:' || verified_schema,0))) so in-flight allocations see one coherent policy. Direct SQL updates do not themselves take that application lock.

This changes only session allowance; a pre-existing view override is preserved. Updating a column to NULL resumes tier inheritance. Updating it to -1 explicitly grants unlimited usage, including over an otherwise finite tier. A finite override can also restrict an unlimited tier. Responses serialize unlimited limits as JSON null; the legacy quotaExempt field means unlimited sessions, not administrator authority or exemption from view limits.

## Enforcement and content preservation

A limit answer says which tier/resource limit was reached, actual usage and what can be done. Trial errors say **trial tier limit**, not free limit. Agents and REST receive code/message and structured limit details (resource, tier, limit, used, whatYouCanDo, contact, paidPlans:false).

Active session slots count owned nonarchived user-created sessions, excluding legacy generated Home sessions. Archived sessions remain stored; the unchanged storage guard permits five times the finite session quota. Restoring a session consumes an active slot. Session creation/restore and publication run inside the existing schema-wide PostgreSQL transaction advisory lock, so concurrent writers cannot oversubscribe.

View quotas belong to the session OWNER, not the editor/publishing account. They count retained nonempty views across all displays, including archived views, plus pending publications at submission. Final history append enforces the current database quota as well, including edits and other direct history writers. Reducing a limit while work renders may refuse that work; it does not evict older content. Existing over-limit sessions/views remain accessible, archived records remain retained, and no content is truncated/deleted by the quota migration. History navigation and presentation/procedure/display-sync positioning consume no new publication slots; clear frames remain available at capacity. Each newly retained edit/publication consumes a slot. No per-display eviction exists.

Capture quotas are outside this report and retain their previous policy; storage/byte/rate/concurrency guards and all authentication/authorization checks still apply.

## Migration and rollback contract

The exact forward SQL is exported as ACCOUNT_QUOTAS_SQL in src/server/database-migrations.ts and checksummed into schema_migrations version 3. It runs within the existing schema advisory-lock transaction before listener admission; one failure rolls back both new tables, all seeded rows and the ledger entry. Second startup checks its checksum and **does not overwrite customized defaults/overrides**. No existing document, user, session, view, report or administrative flag is rewritten.

Parent rollout: stop all writers; retain a coherent full database backup and old binary; inventory prior account-tier/free grants, usage and configured legacy session env value. If that environment value intentionally differs from 10, obtain the intended DB default/overrides before enabling the new binary—there is deliberately no implicit env import. Use the packaged schema-only runner before the ended-session tool: node dist/server/migrate-schema.js --apply --expected 2. It admits only exact known schema/data ledgers and holds runtime/schema/write guards on the same transaction connection; it creates no Store, service, timer or listener and runs no historical data normalization. Verify exact tables/defaults/free preservation and old-row fingerprints, run node dist/server/migrate-schema.js --apply --expected 3 and verify no delta, then perform the separately inventoried ended-session prestart before starting the tested candidate. The expected schema is a strict compare-and-set guard: expected 2 against schema 3 refuses, rather than silently retrying. After an uncertain result inspect ledgers/fingerprints before deciding the next action. Its prestart exact-ledger verifier now expects schema 3; the ended-session prestart tool must run after this schema migration. Never invoke an old prestart binary against schema 3.

**Binary rollback alone is not compatible:** 0.48.1 rejects schema version 3. Preferred rollback before reopening traffic is the coherent pre-upgrade database + old binary. After writes, do not restore an old backup and lose work. An operator-reviewed compatibility down migration must first export both quota tables and preserve their customized rows, stop all writers, verify schema 3 checksum, then transactionally drop account_usage_overrides and account_tiers and delete ONLY schema_migrations version 3. All earlier documents/ledgers remain. The old binary ignores any new quota tier names (falls back to trial), ignores overrides and restores its old global 1000-view/env-driven session policy; inventory/reconcile new tier assignments before such rollback. Re-upgrade after dropping the tables reseeds defaults, so saved custom quotas must be explicitly restored. No live migration or rollback is authorized by this document.

# Safe schema fallbacks

Every effectful MCP operation with a top-level requestId accepts omission and generates a unique ID. Agents must still supply stable IDs for retry safety; omitted IDs cannot deduplicate retries. Read-side requestId selectors remain unchanged. Revision/version guards can be omitted under the current mutation policy; when supplied they must be actual current state and stale guards are rejected. Target identity, access scope, participant identity, source coordinates and content are never fabricated. A publication with an explicit session but omitted display target uses that session's stable primary display; it does not broadcast or choose whichever screen happened to be active. Supply explicit display IDs to choose other or multiple authorized targets. No access scope is inferred or broadened.

# Scoped settings

Ask whether changes apply to the current session, the account’s new-session defaults, a team, or an organization. `kanvas_operate` with `operationId:"kanvas.settings.update"` and nested `arguments` accepts scope (session/account/team/organization), config, expectedRevision for that scope and groupId for group scopes. Group writes require owner/admin membership; a session editor cannot change group defaults without that role. Group defaults support regional and reading settings as well as appearance. Precedence in group-associated sessions is installation/session baseline → organization → team → explicit personal defaults → explicit session overrides. Standalone existing sessions remain unchanged by account default updates.

Publish settings with data.dimension (for example timeFormat or unitSystem) to show just one choice. Changing a scope resets unsaved changes and loads that scope’s values.

# Archive and permanent deletion

Use `kanvas.archive.list` to find retained archives. `kanvas.archive.create` reversibly archives and `kanvas.archive.restore` restores the same IDs. Each accepts resource session/display/view, sessionId, and targetId for a display/view; targetIds selects a batch of retained views in one session. No action selector or legacy alias exists. Archives remain hidden from normal reads and retained indefinitely; no automatic purge.

Permanent deletion uses kanvas_delete with operationId kanvas.archive.delete. Every selected session, display or retained view must already be archived. A non-archived or mixed batch is refused atomically with ARCHIVE_FIRST; deletion never archives implicitly. Archive and restore also use kanvas_delete. Client approval preferences do not replace this server-side safety boundary.
