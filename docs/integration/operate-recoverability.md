# Operate effects and recovery audit — December 6 DEV round

Scope: every Operate operation in the baseline a389cb465597f1c47f24681758c1f93477a74f88, plus history read, atomic reports.update and knitting.row, excluding retired session.end (213 total operations: 179 Operate, 11 Delete, 23 Share). The inventory below is guarded against additions/omissions by a catalog test. This is a source audit, not a claim that every input combination or external client has been exercised.

## Conclusion and minimum truthful path

The desired prompt-free routine tool is understood. However, **recoverable is not additive**, and **nothing is deleted is false** for the current Operate surface. The official MCP 2025-11-25 ToolAnnotations schema says: “If false, the tool performs only additive updates.” Rechecked 2026-12-06 at https://modelcontextprotocol.io/specification/2025-11-25/schema#toolannotations-destructivehint. The field is a hint, not a client permission bypass; no setting guarantees Claude Always allow or suppresses prompts.

Concrete counterexamples beyond retired session.end:
- profile.update deletes previous avatar bytes; group.update deletes previous logo bytes. Saving a URL in settings history does not restore those bytes (accounts.ts, account-images.ts).
- notifications.send/link.open cannot unsend a push or undo an already opened external page; screen.control signout removes access. Code-checked login/pairing/screen approvals consume requests and grant access; later revocation does not erase past access.
- checklist.update prunes bounded old revisions; planner/draft edits remove or replace current items/proposals. Retained display history helps recover content but is not additive current-state semantics.
- monitoring.stop cancels work; monitoring.update replaces configuration and resets health. Missed samples and previously delivered external requests cannot be recovered.
- toast/decision/pointing cleanup expires or removes transient state. Decision outcomes cannot be made never-happened; ordinary decision retention is bounded.

## Superseding owner policy decision — 2026-12-07

The owner explicitly chose tool-level and every per-operation kanvas_operate destructiveHint:false for this DEV release despite the semantic exceptions above. This supersedes the earlier recommendation to retain aggregate true. Delete/Share effect metadata remains unchanged; no operation repartition occurs in this round. Future repartition/redesign requires a separate decision. Runtime authorization, scopes, confirmations, CAS, revocation and archive-first safeguards are unchanged.

This flag choice is not evidence of additive-only behavior or full recoverability, and does not guarantee any external client's approval UX. Actual Claude behavior remains acceptance testing after DEV deployment. The previous 0.47 acceptance does not authorize main/PROD promotion of 0.48.

## Verified follow-up behavior — report 9bc5bba3

Isolated DEV PostgreSQL/service regressions verify that navigating back after planner.edit restores the saved planner items and committed iCalendar export, not only a visual snapshot. The persisted display view is the planner's authoritative data; a subsequent edit starts from the restored items. Current revision, credential scope, revocation and membership checks still apply. History is content, never replayed account authority.

Each distinct successful live.push sample appends a retained display-history entry, including a new request with an unchanged numeric value. Identical request retries do not duplicate it. Back navigation restores the prior sample values. Clear modes black, white, empty and ready each retain a blank entry, allow back to the prior content and forward to the blank, and leave other displays intact. These paths already existed; no history storage/runtime change or migration was needed.

These are server/data observations using synthetic isolated accounts, not physical screen paint, native Android/TV behavior or Claude permission-prompt evidence. Existing history quotas and retention limits still apply. The exact test command and results are retained in the private release handoff.

## Settings and guidance history

New kanvas.history.read (through kanvas_operate) reads exact prior stored values for preferences, session-config, session-context, group, active guidance, private guidance drafts, personal guidance library, decision-settings and decision-policy. Capture occurs atomically with the replacement, including writes through HTTP or helper paths. Identical writes do not add snapshots. Rollback rolls both state and history back. First guidance/default-preference/context/decision-settings replacement preserves the built-in prior value. No credentials, raw requests, transient telemetry or arbitrary document kinds are captured.

Current account authority is checked each time. Session history is owner-only; group history requires current owner/admin authority; private drafts remain author-specific. Selected-session credentials cannot read account history. Revoked credentials and foreign targets cannot read it. History is ordered by a database sequence (stable even for same-millisecond writes) and paged (default 3, maximum 10, trimmed to a bounded response); copy selected fields into the existing authorized write with the current revision guard. There is no privileged restore endpoint and old saved membership/ownership fields must never be replayed as authority. Group logo URLs can point to deleted assets; those bytes are NOT recoverable by this mechanism. Decision policy restoration still requires the existing human-authority checks.

History starts at installation/first subsequent replacement; overwritten pre-upgrade values cannot be reconstructed. No automatic history pruning is introduced: these private prior settings/guidance values remain stored, including after an object becomes inaccessible, until explicit future retention/deletion policy or authorized database lifecycle removes them. This increases storage and extends private-data retention; it is not a claim of indefinite availability. Ordinary session deletion can remove session-linked snapshots. No live migration or data writes were performed by this worker.

Example: read {kind:"preferences"}; choose entries[n].value.config; call preferences.update with that config and the **current** expectedRevision. For guidance, read {kind:"agent-guidance",scope:"session",targetId:"session-id"}, then guidance.set with selected text and current revision. For a draft use kind:"agent-guidance-draft" and guidance.draft.edit. Reapplying old values is itself a new mutation; do not retry blindly or restore external effects.

## Inventory categories

- **read:** declared read-only operation; no overwrite recovery needed for its documented primary effect. Authorization/activity bookkeeping and external reads are not certified side-effect-free.
- **history:** prior settings/guidance values are captured by the new allowlisted history; referenced assets/access/external effects are not restored.
- **view-history:** content is retained through display history/pins/deck mechanisms as documented; current state changes and auxiliary bounded retention remain non-additive.
- **create:** creates/imports/appends content; quotas, bounded feeds and external delivery may limit retention. Not a universal additive certification.
- **control:** transient/navigation/device state can often be set again, but prior state is not a complete undo log and elapsed or external effects cannot be undone.
- **outcome/access:** consumes approvals, acknowledges/changes workflow outcomes, visibility or access; reversal is not equivalent to recovering original state.
- **loss/replacement:** explicit replacement/deletion or bounded retention with no complete guaranteed recovery.

Every Operate operation now has destructiveHint:false, matching its tool as explicitly decided by the owner. The inventory is an explicit audit classification, not an authorization registry or runnable dispatch table.

| Operation | Classification | Recovery limit |
|---|---|---|
| kanvas.session.key.list | read | Primary read; current authorization still applies. |
| kanvas.decision.show | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.decision.create | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.decision.read | read | Primary read; current authorization still applies. |
| kanvas.decision.answer | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.decision.withdraw | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.decision.checkpoint | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.decision.policy.save | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.decision.settings.read | read | Primary read; current authorization still applies. |
| kanvas.decision.settings.update | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.link.open | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.satisfaction.read | read | Primary read; current authorization still applies. |
| kanvas.interactions.read | read | Primary read; current authorization still applies. |
| kanvas.interaction.ack | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.seat.map.update | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.menu.update | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.kanban.update | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.signage.update | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.knitting.row | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.account.templates.create | create | New content/record; limits and delivery caveats apply. |
| kanvas.account.templates.list | read | Primary read; current authorization still applies. |
| kanvas.account.templates.publish | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.media.copy.from.asset | create | New content/record; limits and delivery caveats apply. |
| kanvas.media.list | read | Primary read; current authorization still applies. |
| kanvas.media.get | read | Primary read; current authorization still applies. |
| kanvas.archive.list | read | Primary read; current authorization still applies. |
| kanvas.browser.auth.list | read | Primary read; current authorization still applies. |
| kanvas.app.auth.list | read | Primary read; current authorization still applies. |
| kanvas.guidance.library.list | read | Primary read; current authorization still applies. |
| kanvas.guidance.library.save | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.guidance.library.activate | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.guidance.read | read | Primary read; current authorization still applies. |
| kanvas.guidance.set | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.guidance.draft.edit | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.guidance.draft.save | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.guidance.suggestions.list | read | Primary read; current authorization still applies. |
| kanvas.guidance.suggestions.import | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.diagnostics.read | read | Primary read; current authorization still applies. |
| kanvas.flashcards.read | read | Primary read; current authorization still applies. |
| kanvas.flashcards.control | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.flashcards.show | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.checklist.read | read | Primary read; current authorization still applies. |
| kanvas.checklist.update | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.checklist.show | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.agents.read | read | Primary read; current authorization still applies. |
| kanvas.friction.read | read | Primary read; current authorization still applies. |
| kanvas.monitor.stream.read | read | Primary read; current authorization still applies. |
| kanvas.board.read | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.board.overview | read | Primary read; current authorization still applies. |
| kanvas.board.messages.seen | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.icons.search | read | Primary read; current authorization still applies. |
| kanvas.fonts.list | read | Primary read; current authorization still applies. |
| kanvas.pointer.control | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.pointer.read | read | Primary read; current authorization still applies. |
| kanvas.pointing.configure | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.pointing.read | read | Primary read; current authorization still applies. |
| kanvas.autoplay.control | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.autoplay.read | read | Primary read; current authorization still applies. |
| kanvas.tool.log.append | create | New content/record; limits and delivery caveats apply. |
| kanvas.tool.log.read | read | Primary read; current authorization still applies. |
| kanvas.scoreboard.control | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.shares.read | read | Primary read; current authorization still applies. |
| kanvas.notifications.targets | read | Primary read; current authorization still applies. |
| kanvas.notifications.rename | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.notifications.send | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.screen.control | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.login.read | read | Primary read; current authorization still applies. |
| kanvas.login.decide | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.screen.read | read | Primary read; current authorization still applies. |
| kanvas.screen.decide | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.address.customize | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.progress.append | create | New content/record; limits and delivery caveats apply. |
| kanvas.procedure.control | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.display.current | read | Primary read; current authorization still applies. |
| kanvas.view.validate | read | Primary read; current authorization still applies. |
| kanvas.styles.list | read | Primary read; current authorization still applies. |
| kanvas.preferences.read | read | Primary read; current authorization still applies. |
| kanvas.preferences.update | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.address.get | create | New content/record; limits and delivery caveats apply. |
| kanvas.pairings.read | read | Primary read; current authorization still applies. |
| kanvas.pairing.decide | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.viewers.read | read | Primary read; current authorization still applies. |
| kanvas.display.inspect | read | Primary read; current authorization still applies. |
| kanvas.session.overview | read | Primary read; current authorization still applies. |
| kanvas.toast | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.session.log | read | Primary read; current authorization still applies. |
| kanvas.map.camera | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.client.context.update | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.catalog.show | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.window.viewport | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.window.overview | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.devices.read | read | Primary read; current authorization still applies. |
| kanvas.participants.read | read | Primary read; current authorization still applies. |
| kanvas.device.present | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.window.present | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.displays.identify | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.display.lockdown | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.device.lock | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.device.unlock | outcome/access | Workflow/access/seen state changes; cannot erase past access or delivery. |
| kanvas.device.update | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.start.read | read | Primary read; current authorization still applies. |
| kanvas.session.rename | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.display.rename | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.chat.append | create | New content/record; limits and delivery caveats apply. |
| kanvas.selection.set | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.profile.read | read | Primary read; current authorization still applies. |
| kanvas.profile.update | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.groups.list | read | Primary read; current authorization still applies. |
| kanvas.group.read | read | Primary read; current authorization still applies. |
| kanvas.group.create | create | New content/record; limits and delivery caveats apply. |
| kanvas.group.update | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.group.access.read | read | Primary read; current authorization still applies. |
| kanvas.session.context.read | read | Primary read; current authorization still applies. |
| kanvas.session.context.set | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.activity.read | read | Primary read; current authorization still applies. |
| kanvas.analytics.read | read | Primary read; current authorization still applies. |
| kanvas.topology.read | read | Primary read; current authorization still applies. |
| kanvas.draft.read | read | Primary read; current authorization still applies. |
| kanvas.draft.edit | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.draft.suggest | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.draft.review | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.planner.read | read | Primary read; current authorization still applies. |
| kanvas.planner.edit | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.planner.propose | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.planner.review | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.planner.finalize | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.displays.sync | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.displays.sync.read | read | Primary read; current authorization still applies. |
| kanvas.account.details | read | Primary read; current authorization still applies. |
| kanvas.session.start | create | New content/record; limits and delivery caveats apply. |
| kanvas.account.inventory | read | Primary read; current authorization still applies. |
| kanvas.connection.redirect | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.help.visual | read | Primary read; current authorization still applies. |
| kanvas.help.show | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.navigation.control | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.navigation.read | read | Primary read; current authorization still applies. |
| kanvas.pin.save | create | New content/record; limits and delivery caveats apply. |
| kanvas.pin.recall | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.pins.read | read | Primary read; current authorization still applies. |
| kanvas.presentation.navigate | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.presentation.create | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.presentations.list | read | Primary read; current authorization still applies. |
| kanvas.presentation.cue | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.timer.control | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.monitoring.start | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.live.push | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.monitoring.read | read | Primary read; current authorization still applies. |
| kanvas.monitoring.update | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.monitoring.stop | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.feedback.submit | create | New content/record; limits and delivery caveats apply. |
| kanvas.error.report | create | New content/record; limits and delivery caveats apply. |
| kanvas.report.patch | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.report.update | loss/replacement | Replacement, deletion or bounded history; not fully recoverable. |
| kanvas.reports.read | read | Primary read; current authorization still applies. |
| kanvas.session.create | create | New content/record; limits and delivery caveats apply. |
| kanvas.session.state | read | Primary read; current authorization still applies. |
| kanvas.settings.update | history | Prior scalar/document value retained; reapply via guarded normal writes. |
| kanvas.display.pip.read | read | Primary read; current authorization still applies. |
| kanvas.display.pip.update | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.sessions.list | read | Primary read; current authorization still applies. |
| kanvas.display.register | create | New content/record; limits and delivery caveats apply. |
| kanvas.display.update | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.display.capture.request | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.display.capture.status | read | Primary read; current authorization still applies. |
| kanvas.display.snapshot | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.display.edit | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.view.patch | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.publish | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.update.status | read | Primary read; current authorization still applies. |
| kanvas.display.history | read | Primary read; current authorization still applies. |
| kanvas.display.navigate | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.video.control | control | Can issue another control; no complete prior-state/external-effect undo. |
| kanvas.video.status | read | Primary read; current authorization still applies. |
| kanvas.displays.clear | view-history | Retained view can be navigated/republished; not a complete auxiliary-state undo. |
| kanvas.dataset.import | create | New content/record; limits and delivery caveats apply. |
| kanvas.asset.import | create | New content/record; limits and delivery caveats apply. |
| kanvas.asset.export | read | Primary read; current authorization still applies. |
| kanvas.history.read | read | Authorized paged prior settings/guidance values; no implicit restore. |
| kanvas.reports.update | loss/replacement | Atomic report status/note batch with per-item current authority and CAS; retained report history, not a general undo. |
