# Claude connector directory readiness — December 6 DEV candidate

This is a release checklist and proposed listing, not a submission or certification. “Met” refers only to the stated source/test evidence. Hosted DEV acceptance, authenticated Claude UX and owner policy acknowledgments remain acceptance work. Actual Claude UX is owner testing after DEV deployment, not a predeployment gate. No reviewer account, invitation, public share or submission is created by this document.

## Current-round recoverability and submission note

The requested Operate destructiveHint:false is **not met**: recoverable replacements are not additive under MCP. The prior 0.47 accepted-A decision below is historical, not new-round approval. The [complete effect/recovery audit](operate-recoverability.md) inventories all Operate operations, concrete deletion/external-effect counterexamples, new atomic settings/guidance history, retention/privacy limits and the two truthful policy options. Recommended minimum: retain true, ship recovery improvements, and observe actual client permission UX after DEV deployment. Do not submit “nothing is deleted”, “all changes recoverable”, or “prompt-free”. This document performs no submission.

## Requirements

| Requirement | Status | Evidence / remaining action |
|---|---|---|
| HTTPS remote Streamable HTTP | Owner action | Implemented /mcp transport; parent must verify the approved deployed endpoint and TLS. Local HTTP tests do not prove public reachability. |
| OAuth 2.0 with Claude | Owner action | Existing OAuth implementation retained; authenticated Claude connection/refresh/revocation must be observed on candidate deployment. |
| Four named tools, titles, explicit annotations | Met (source) | discovery.ts exposes exactly discover/operate/delete/share, explicit four booleans and titles; tool-groups tests enforce the surface. Names are below 64 characters. |
| Truthful destructive annotations | Met (existing conservative flags; new false request unresolved) | Operate/Delete/Share destructiveHint:true; Discover false. Non-additive lifecycle, settings replacement, archive/restore and revocation effects are preserved independently of grouping. Explicit true is never erased; unknown/non-read-only effects retain conservative true rather than an unsupported additive guarantee. |
| Operate external-effect disclosure | Met (existing conservative flags; new false request unresolved) | Operate openWorldHint:true covers external links/monitoring, metadata, renderer resources and push. Share is also open-world. This replaces the prior requested false target without changing placements. |
| Safe/unsafe split directory rule | Owner/client review | Four groups remain as requested; destructive:true now truthfully exposes potential non-additive effects on all three execution tools. Mixed reads/writes in Operate and directory acceptance still require external assessment; approval is not inferred. |
| Factual, accurate descriptions and instructions | Met (source review) | Descriptions state scope and boundaries, not compulsory calls, unrelated behavior, promotion, hidden instructions, or external behavioral instructions. Discovery does not read live session/receiver state or execute nested operations. Authenticated private-template catalog/schema documentation remains account-scoped; it is not an anonymous static catalog. |
| Valid parameters, validation, actionable errors | Owner action | Focused automated suites are required in release evidence; final deployed four-tool success/error receipts still required. No claim that every parameter combination has been executed. |
| Bounded responses and minimal collection | Met (source design) | Existing schemas, limits, paging and account authorization retained. No host memory/chat-history/user-file inspection is introduced. Owner must approve privacy policy accuracy. |
| Service-matching domain / first-party APIs | Owner action | kanvas.host is the intended service; optional monitoring, asset lookup, push and renderer external resources need truthful disclosure and policy assessment. Do not acknowledge exclusively first-party calls without resolving these paths. |
| No financial transfer / AI media generation | Met (scope review) | This surface displays supplied content, diagrams and UI. It does not introduce financial-transfer or model media-generation tools. |
| Public setup documentation | Owner action | connector-setup.md and generated help/reference are repository artifacts. Publish approved four-tool guidance with release and verify the public URL; no live website was edited here. |
| Privacy URL | Owner action | /legal/privacy is the intended existing page; confirm public availability and accuracy on deployed service. |
| Support | Met (supplied contact) | kanvas@open-kanvas.ai; owner verifies mailbox operations. |
| Icon | Owner action | Choose/approve existing Kanvas brand asset and portal-required format; no invented trademark rights or portal dimensions. |
| Listing fields / categories / permanent slug | Owner action | Draft below; owner chooses offered categories and approves permanent slug. |
| Use cases, prerequisites, read/write disclosure | Met (draft) | Included in setup and draft below. |
| Populated reviewer account / instructions | Owner action | Proposal below only. Account, external access and invitation require owner authorization. |
| Every tool tested in Inspector or actual Claude | Not met | Internal SDK/HTTP tests are not MCP Inspector or actual Claude. Run all four in the approved external client and record results. |
| Actual Claude tools/permission UX | Not met | No authenticated Claude custom connector was available. No observed tool list, permission labels, always-allow behavior or prompt screenshots are claimed. |
| Seven portal acknowledgments | Owner action | Owner individually reviews directory guidelines; first-party API usage; financial transactions; AI media generation; prompt injection; conversation-data collection; public documentation. External effects and mixed read/write grouping remain explicit review items. |
| Paid-plan portal submission | Owner action | Owner uses claude.ai/directory/manage after acceptance. No automatic/community listing or human-review outcome is promised. |

## Proposed listing

- **Name:** Kanvas
- **One-liner:** Turn supplied content into persistent visual workspaces, then read, update and share authorized sessions through your assistant.
- **Description:** Kanvas gives an assistant an authorized visual workspace for text, checklists, comparisons, charts, documents and supplied media. Connect your Kanvas account using OAuth and open a browser receiver to see published views. The connector reads authorized account and session state and writes content, decisions, display settings and collaboration data. Four tools separate documentation discovery, routine operations, removal and sharing. Removal and sharing remain distinct client permission choices, while server-side account, session and membership checks apply to every request. Sessions, displays and retained views must be archived before permanent deletion. Kanvas does not generate AI images, video or audio, transfer money, or request access to your assistant conversation history. Some requested operations can contact external URLs or display external resources. An account and a supported remote MCP client are required; a receiver browser is needed for visual presentation.
- **Category candidates:** Productivity, Collaboration, Data visualization (choose 1–5 categories actually offered by portal).
- **Proposed permanent slug:** kanvas (availability and final choice are owner decisions).
- **Use cases:** present a project checklist; compare alternatives visually; inspect existing views; resolve an authorized decision; archive or restore a sample; share only with an expressly selected recipient.
- **Prerequisites:** Kanvas account, authenticated supported remote MCP client, receiver browser for presentation, and explicit permission for destructive/access-changing tasks.

## Reviewer fixture proposal (no provisioning performed)

Create an isolated owner-approved reviewer account containing only synthetic data. Prepare three sessions: Welcome/Getting Started with a title view and checklist; Project Review with a comparison and chart; Archive Lab with an archived disposable view plus an active view to demonstrate ARCHIVE_FIRST. Include two named displays, one private saved template, and a decision with clear choices and no real-world consequence. Prepare one owner-authorized read-only sample share without real personal data; verify its scope and revoke it after review. Never use production customer material or grant administrator rights.

Reviewer instructions: sign in using privately delivered credentials; complete OAuth; refresh tools; confirm all four exact names and titles; record actual permission options; read discovery; use Operate to list and publish a synthetic view; try an intentionally wrong dispatcher and confirm refusal; archive/restore the disposable view using Delete; demonstrate active permanent-delete refusal, then archive and delete only the disposable view; create/revoke an authorized sample share using Share. Record requests, response status and client prompt behavior without secrets. Finally revoke OAuth/share access and close any fixture sessions according to owner-approved retention.

Actual Claude acceptance record must include date/client version/account identity (non-secret), endpoint, screenshot of exactly four tools, each tool's available permission choices, prompts observed for valid calls and wrong-group refusal, disconnect/reconnect/root-reload behavior, and explicit deviations. Physical receiver permissions are separate from Claude tool approvals.

## Current directory-source audit (2026-12-05)

Reviewed https://claude.com/docs/connectors/building/submission and https://claude.com/docs/connectors/building/review-criteria (HTTP 200). These sources may change; recheck at submission. Portal requirements do not imply acceptance.

- **Owner action:** supply company/app identity, contact and security/support contacts, accurate data-handling/privacy answers and an approved brand icon. Never invent an entity, ownership rights or a compliance acknowledgment.
- **Draft limits:** app name ≤100 characters, short description ≤200, long description ≤2000; choose 1–5 actual portal categories. Validate final copy and permanent slug in the real portal.
- **Owner action:** declare relevant owned UI and open-link origins where the portal requests them. External monitoring/rendered URLs are not implicitly owned origins.
- **Conditional:** MCP App carousel requires 3–5 PNG screenshots at least 1000 pixels wide under the current instructions. The ordinary external receiver connector is not automatically an embedded MCP App; confirm applicability before supplying screenshots.
- **Not met:** test every tool in MCP Inspector or actual Claude. Review guidance recommends both; internal SDK tests are not a substitute. Record the actual four tool titles, permission choices and success/refusal/error prompts, not inferred annotation behavior.
- **Historical 0.47 annotation decision (2026-12-06):** owner accepted truthful aggregate flags with unchanged placements. Official MCP false means only additive; Operate/Delete/Share are true. No directory approval is inferred from that decision.
- **Not performed:** authenticated custom-connector UX, reviewer provisioning, submission, policy acknowledgments and live documentation publication. Parent/owner must perform these after approved DEV deployment.
