# Documentation-only intent preparation

Use kanvas_discover with catalog: operations, action: resolve, a short query and optional parameters/sessionId/displayId/activeContext. The same documentation fallback works through kanvas_operate with operationId: kanvas.discover. No account read operation is callable through Discover.

Resolve matches five documented families: selection/filter/sort/highlight, navigation, patch/edit, supplied publication and inspect/interactions. It returns the canonical schema, annotations, assigned tool, supplied arguments, missing fields and uncertainty. Ambiguous or unsupported requests return alternatives or examples. Exact source edits and selection fields must be supplied, never inferred from private current content.

It does not list sessions, inspect displays, resolve targetRef, select a sole receiver, retrieve revisions or verify access. Read that state through Operate first. Explicit malformed arguments remain errors instead of falling back to context. A syntactically ready call is only a recipe: execution rechecks current account/session authority, revision and target validity. Discovery is neither execution nor consent, and a prepared foreign identifier grants no access.

Example: query "edit current view" with parameters containing sessionId, displayId, expectedRevision, requestId and exact operations. The returned call uses kanvas_operate. For missing live context, discover the relevant kanvas.sessions.list, kanvas.display.current or kanvas.devices.read contract and execute it through Operate. Current receiver paint still requires actual acknowledgements after publication.
