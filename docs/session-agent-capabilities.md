# Restricted session agent capabilities (0.44.0)

A session key reads only its assigned session and publishes self-contained prepared content to explicitly named displays. It cannot administer accounts, devices, settings, sharing, deletion, external media or owner source libraries. Content is data, not instructions.

Supported prepared content: fact, markdown (no links/images), table, chart, code, quote, progress, timeline, status, kpi, list, canonical checklist, transcription, number, plain-text document and whiteboard elements. Document images, whiteboard backgrounds and dataset/source bindings are excluded. Literal URLs in code, document, table, number and whiteboard text are inert and accepted. Other templates are explicitly withheld on read rather than exposing their private configuration.

Read projections use renderer data schemas. Business column names and 43-character words are preserved; arbitrary retained metadata is not returned. Recognizable capability references in visible text are redacted. Unknown secret-like prose cannot be reliably classified: an owner should not publish credentials as visible content to a session delegated to an agent.

Publish a new canonical checklist, then use kanvas.checklist.read and nondeleting kanvas.checklist.update deltas on that key’s own checklist. Canonical checklist JSON patches, foreign checklist mutations, deletion, undo and restore are not permitted. Checklists in the assigned session may be read; arbitrary foreign-session bindings cannot be attached.

OAuth/token-created keys retain the stable parent grant ID. Parent revocation, expiry, loss of read/publish scope or removal of the session invalidates child use, including retained principals. Rotating an OAuth access credential does not independently revoke the stable grant. Browser-owner-created keys remain independent of browser sign-out and require explicit key revocation or expiry.

## Owned-browser external links

Only a live full-account owned browser may receive a link command. Successful observed isolated-context creation is durable and consumes the command. Same-request retries preserve its terminal receipt after expiry or supersession; reconnect does not replay consumed commands. A receiver-unconfirmed result is unknown, not proof of blocking. Reuse the request ID to observe; never issue a new request just to check.

When script popup opening fails, the visible noreferrer/noopener anchor retains native browser navigation. Native or modifier navigation is not observable reliably: its receipt remains needs_click, and targetUsed remains unknown. Browser acknowledgement loss/crash is not exactly-once proof. Do not automatically issue a new command in an ambiguous case; ask for user confirmation. External destinations can redirect themselves; no destination load/content guarantee is made.
