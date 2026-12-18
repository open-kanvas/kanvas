# Failure telemetry contract

HTTP completion events retain explicit decision reasons without inspecting bodies, headers, URLs, exception messages or stacks. `properties.errorCode` must be an exact member of the static `telemetry-reasons.ts` allowlist. `reasonKind` is `known`, `expected` (missing-bearer MCP challenge or pending OAuth device authorization), or `unknown`. `UNKNOWN_REASON` means no recognized reason was supplied; HTTP status alone never identifies a cause. Explicit OAuth redirect errors retain a reason even at HTTP 303.

`correlationId` is a fresh server UUID per request, never an incoming ID. Raw events inside that context share it. It is not a credential and is not added to response headers. `limitLayer` is an exact enum of limiter purposes or MCP subscription/global/principal capacity. Response statuses/envelopes are unchanged. In particular, existing MCP parser middleware may convert an earlier global write-limit exception to HTTP 400; telemetry preserves the original RATE_LIMIT/write decision rather than claiming malformed JSON.

Document transitions retain UUID `documentId` from the store key and UUID `updateId` when present, plus allowlisted `code`/`errorCode`. Tool terminal rows retain server-generated `invocationId` and normalize failure reasons using their terminal status. Lifecycle stages ending in `.failed` normalize reasons even when the record has no `status`; missing/unrecognized codes remain `UNKNOWN_REASON` / unknown. Caller-chosen request IDs are excluded. Non-UUID store keys use a domain-separated SHA-256 correlation, retaining immutable identity without exposing composite or credential-shaped keys. Historical rows are not backfilled or joined to current documents to invent historical state.

## Coverage

- Global errors: exact application code, JSON/body validation, unexpected `INTERNAL_ERROR`.
- MCP missing bearer: expected `AUTH_CHALLENGE`; malformed/rejected bearer: `INVALID_TOKEN`; unrecognized authorization exception: `AUTHORIZATION_ERROR`, not proof of invalid credentials.
- MCP direct branches: request bounds, subscription/global/principal capacity, legacy session unavailable, initialization required, invalid subscription/resource denial, transport failure.
- OAuth error/redirect wrappers: `OAUTH_*`; access rate limits retain their exact purpose before OAuth conversion.
- Login-create/lookup/decision, generic write/auth/stream/picker limits have explicit layers. Readiness, media range, retired signup, public docs, picker and privacy-lock direct failures are covered.
- Regular and discovery tool failures retain exact allowlisted codes from application-owned error classes, independently of response normalization. InputError/Zod validation is INVALID_ARGUMENT; unexpected exceptions and unrecognized/untrusted codes are `UNKNOWN_REASON`, never inferred from HTTP status. Successful calls have no error code.
- HTTP/tool recording failures increment fixed-size saturating process-local counters exposed by `telemetryRecordingHealth()` and fixed-text warnings at exponentially spaced counts. No thrown value or request metadata is logged. Counters reset on restart; they are not a durable incident ledger.

## Explicit limits

This is not complete attempt accounting. Recording follows response finish; disconnects, crashes, failures after stream headers, pre-Express/proxy/TLS rejection and process termination may be absent. SDK-generated failures without application decisions are `UNKNOWN_REASON`, never reverse-engineered from response payloads. Monitor-stream ingress remains intentionally live-only, including rejected posts; successful polling/diagnostic suppression remains. Picker HTTP errors are now retained instead of suppressing 4xx.

Browser reports remain authenticated accepted submissions with existing category/status fields. Retained error reports explicitly carry `UNKNOWN_REASON` / unknown: an HTTP status, including browser status 0, is not a causal diagnosis. No client-supplied code, exception text or new browser reason taxonomy is accepted, and there is still no complete browser attempt denominator. These annotations do not improve useful machine-cause coverage or make unknown failures quiet. Navigation retains a supplied `NAVIGATION_UNSUPPORTED` but never invents it for old clients or historical failures. Tools retain terminals, not durable starts/crash accounting. Tool errors within HTTP 200 must be counted from tool rows. Existing client-context metadata is unchanged; new reason/correlation fields never copy client strings.

## Consumer compatibility

New reason annotations use the existing exact code/reason-kind vocabulary and do not change event identity, terminal counts, authorization, limits, or response envelopes. Never backfill historical causes from current document snapshots. Missing reason-kind coverage and useful machine-cause coverage are distinct: explicitly unknown failures remain unknown and actionable.

A confirmed routine MCP challenge requires the exact tuple AUTH_CHALLENGE, expected, HTTP 401, an application-served MCP method (including Express HEAD handling), and no limiter annotation. Route-only/status-only suppression must not hide explicit token rejections, unknown metadata, contradictory tags, or 429/5xx. Consumers should pin and test the current producer code allowlist; updating a producer is not permission to change a separately managed monitor. Navigation codes `NAVIGATION_FAILED` and `NAVIGATION_NOT_APPLIED` also need explicit consumer recognition rather than a regex fallback.
