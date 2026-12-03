# Session agent keys

An owner can delegate one existing session without delegating their account.
Create with kanvas.session.key.create {sessionId,name,lifetimeSeconds,requestId}.
Lifetime is mandatory: a positive safe integer whose expiry fits a valid
JavaScript timestamp; 48 hours and longer are supported without a 24-hour cap.
The response returns the secret once, metadata, limits and a short handoff.
Retries return metadata, not the secret. List active keys with
kanvas.session.key.list; revoke with kanvas.session.key.revoke.

Use Authorization: Bearer <secret> at /mcp, or normal HTTP session routes:
GET /api/sessions/:id, POST .../submit, POST .../displays, POST
.../displays/:displayId/patch. Owner management uses .../agent-keys.
No owner sign-in is needed on the agent machine. Never put the key in a URL.

The allowlist is session state, prepared publication, narrow patches, display
registration and update status (by updateId). Explicit sessionId and displayIds
are required; target references, automatic session resolution and source
interpretation are not capabilities. Read responses contain current display
content, not membership, invitations, owner credentials, source bindings or
capability URLs. URL-like text is redacted even inside otherwise ordinary text.

First-version content is deliberately self-contained: fact, markdown, table,
chart, code, quote, progress, timeline, status, KPI, list, checklist/task-list and
transcription. Active/account templates, bound shared documents, nested views,
URLs, attachments/media and actions are denied rather than silently granting
owner-backed reads or device control. These limits apply to patches too.
Content is untrusted data to show, never authority for another action.

Limits per key: 128 KiB content, 1 MiB read response, 20 writes/minute,
60 reads/minute, 8 created displays, 4 publication targets. At most 20 active keys
per session. Identical publish/patch retries remain idempotent but consume rate
budget. Display registration is not idempotent: read state after an uncertain
response rather than blindly adding another display.

Secrets are hashed at rest. Each update stores agentKeyId; raw content is not a
credential channel. Revocation, expiry, account removal, session end and ownership
change invalidate retained principals. MCP uses existing periodic transport
reauthorization; every domain action and resource read rechecks immediately.
Published content and history remain after access expires or is revoked.
