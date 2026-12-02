# Checklist

A single saved checklist feature, built on the former task list. Task list is a discovery alias, not a second template or operation family.

- **Create** by publishing a `checklist` view once. The server stores the list and assigns each item a stable **number** ("item 7") and an id. A view that carries `checklistId` re-shows the saved list; it never overwrites it.
- **Change** with `kanvas.checklist.update`: `add`, `items` (single fields of single items), `check`, `uncheck`, `remove`, `index` to move, `highlight`, `sort`, `filter`, `columns`. Items that are not named are untouched; numbers remain stable; undo restores the prior number allocator. `expectedRevision` and `requestId` work as for checklists.
- **Read** with `kanvas.checklist.read`: compact rows, filtered and sorted by the server from stored data, or one `item` in full with its stored `detail` and `source`.
- **Show** on any display of the session with `kanvas.checklist.show`.

Columns are open. Start with none and add what the work needs (a common starting point is number, item, status, tags). `status` and `tags` are plain text matched case-insensitively; `statusPalette` is one of the ready-made palettes `traffic`, `testing` or `workflow`. `colors` gives a list its own colours instead of, or on top of, a palette: up to 16 status values each with a `#rrggbb` colour, for example `{"waiting":"#d9a441","shipped":"#4caf7d"}`; its values win over the palette. Any status value is allowed; values with no colour are shown as neutral pills. Both are set when the list is created; `kanvas.checklist.update` does not change them .

Filter and sort run on the stored data, on the server for reads and by the same function on the display: `filter` takes `status`, `tags`, `done` and `fields`, which filters on your own columns in plain text as `column=value` (for example `{"fields":["owner=Anna","owner=Bo"]}`; entries for the same column are alternatives, different columns must all match); `sort.by` takes `number`, `title`, `status`, `tag`, `position` or the key of one of your columns. Matching ignores case.

Each item can store a long `detail` (up to 8000 characters) and a `source`. On a display, agent-expanded items carry their detail; other rows show title and a two-line summary. Done items stay in their written position by default; doneLast:true opts into moving them to the bottom. Expand/collapse item detail locally with its title button or through the agent; ticking is done through the agent. Only that displayed list can be read through the screen-scoped detail endpoint.

Limits: 200 items per list, 50 lists per session, 50 changes per call.


## Subtasks and display references

A parent may carry up to 100 `subtasks:[{id?,title,checked?,status?,description?,detail?}]`. Omitted ids are assigned once. Overview rows show a done/total count; subtasks open with the parent’s detail. `kanvas.checklist.read` with `item` returns all stored subtasks.

Use `kanvas.checklist.update` with `subtasks:[{item:7,add:[{title:"Bars"}],items:[{id:"stable-id",status:"doing"}],check:["stable-id"],uncheck:[],remove:[],highlight:"stable-id"}]`. Each group addresses one permanent parent number or id. Highlighting a subtask also opens its parent; null clears the subtask highlight. Parent and subtask changes share the existing revision/idempotency transaction.

`items[].reference` is free plain text, never an operational key. `showNumber` defaults true and `showReference` defaults false; both can be set independently at creation or through checklist.update. Hiding a number never changes it, and moving/removing items does not reuse their permanent numbers.

New lists use isolated unified-checklist JSON documents; no SQL migration or legacy-data rewrite occurs. Old saved documents remain historical.

A parent plus its subtask detail is bounded to64KiB so an item read remains complete within MCP's response limit. The stored list is bounded to2MiB across cumulative delta updates; rejected updates save nothing.

## Agent-controlled expansion

Use `kanvas.checklist.update` with `expand:[7,"stable-id"]` or `collapse:[7]` to open or close specific parent details and subtasks. `collapseAll:true` closes every item, including the highlighted one. These updates reach displays already showing the list without republishing; item ids and permanent numbers do not change. Reads return the saved `expanded` ids.

Moving the highlight opens only the newly highlighted item and closes the previous item and any local expansions. Highlighting a subtask opens its parent. Within one update, highlight changes apply first, then `collapseAll`, `expand`, and `collapse`. Local title-button choices survive unrelated item edits, but a new agent expansion command takes precedence. Replaying the same request id does not reapply a command; use a fresh request id for a new spoken request.

A published view can provide `expanded:["stable-id"]`; an empty array initially closes everything. When omitted, the highlighted item opens. Persisted disclosure fields require this version or newer for subsequent list mutations; software rollback must preserve those stored documents.


## Held displays and durable updates

`kanvas.checklist.update` saves the durable list even when a matching display is held.
Only matching unheld displays receive the changed view and a new display revision.
Held displays keep their complete stored snapshot, revision and previous delivery
record; no display-change event is emitted for them. The result records
`heldDisplayIds` separately from `displayRevisions` and reports `delivery[id].status:
"held"` without a revision: the old applied revision is not proof of this update.
Mixed targets can therefore report held and applied/offline/failed/unconfirmed together.

An identical request-ID retry does not modify the list again or publish targets
that were skipped. Its held outcome describes that original request, even after
release or subsequent publication; genuinely published revisions are reobserved
and can become superseded. Releasing hold alone does not replay skipped updates.
After releasing it, use `kanvas.checklist.show` with a new request ID to show the latest
saved list. A no-change update neither publishes nor implies browser application.

Collapsed task details are served from the displayed document revision, not the
latest mutable list. Before a held revision first diverges, its complete document
is retained as a session-owned snapshot; repeated updates while it remains held
do not duplicate it. This also keeps detail stable after release until an explicit
show. No existing data is purged. Older pre-fix views without a retained detail
snapshot return unavailable rather than silently showing newer detail.


## Unified checklist contract

Task list is a discovery alias only. Publish template checklist; use kanvas.checklist.read/show/update and checklistId/checklistRevision. Old tasklist operations, the old text-item checklist shape, general view.patch checklist actions and replace/allowRemove are not supported. Historical stored documents are neither migrated nor deleted; new documents use a separate unified-checklist storage namespace.

Items have title (300 characters), optional summary (500), detail (8000), source, reference, status, tags, subtasks and custom fields. Up to 200 items, 2 MiB saved document and 64 KiB parent/subtask read budget. Numbers default on; reference defaults off. showNumber/showReference/showStatus/showTags control columns. Check marks are always visible; status/tags only occupy space when supplied and enabled. Empty custom columns do not occupy space. Only the highlighted item expands by default. Unsorted, unfiltered written order is the default, including checked items.

Updates name items by stable id or number. add creates new items, items changes named fields, remove explicitly deletes named items. Omission never deletes. add/items accept exactly one of index, before or after; relative targets are id or number. Subtasks remain parent-scoped.

The last 20 earlier revisions are readable with revision and listed in retainedRevisions. undo:true restores the immediately previous revision; restoreRevision restores a kept revision. Restoring creates a new revision while preserving the exact prior title, item order, checked states, fields, details, sort/filter, highlight and expansion. Undo/restore is exclusive of other edits. expectedRevision and requestId still protect concurrent writers and retries. Held-display snapshots remain separate from the bounded undo history, so pruning undo history cannot change a held screen.

Highlight changes (including subtask changes), or first showing the list, can bring the current row into view. Unrelated edits, expansion and resize do not pull the viewport back. Explicit navigation and manual scroll cancel an in-flight highlight scroll, without clearing the highlight. Navigation receipts measure the resulting scroll position after paint and fail rather than report applied when the requested position differs.

### Renderer integration

Checklist in src/client/renderers/Checklist.tsx accepts data: ChecklistData and optional sessionId/displayId. The canonical Renderer routes template checklist to it, including gallery/miniature/PiP render paths. Schema and data types are in src/shared/checklist.ts. The scroll root is .checklist-scroll with data-navigation-scroll; it listens for kanvas-explicit-scroll from the navigation layer. Detail fetches use /api/sessions/:sessionId/displays/:displayId/checklist-items/:itemId and are revision-bound to the displayed snapshot. Miniatures without session/display IDs do not request private detail. No task-list renderer or operational alias remains.
