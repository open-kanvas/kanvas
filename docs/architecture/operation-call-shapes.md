# Operation call shapes

Use the tool named by discovery, with `{operationId, arguments}`. Discover reads documentation; Operate runs everyday operations and account/session reads; Delete archives/restores/deletes; Share changes access or publishes to other people. Tool hints do not confer permission or guarantee that a client suppresses approval prompts.

Search/list summaries expose `requiredInputs` and top-level `fields`, with `alternatives` for required target aliases. Search includes bounded action examples. Get provides the complete schema. Required inputs are unconditional; action branches and alternatives carry their own requirements.

- Canonical `displayIds` selects multiple displays. `displayId` is accepted as a singleton alias.
- Canonical `displayId` selects exactly one display. `displayIds` is accepted only with exactly one element. No implicit fan-out or first-element truncation.
- Equivalent aliases can coexist; conflicting values are rejected before execution.
- Navigation: page uses direction/page; zoom uses scale (alias zoom) or in/out/reset direction; scroll uses normalized position/delta or up/down/top/bottom direction. Up/down change normalized position by 0.8; top/bottom set y=0/1. Direction plus coordinates is rejected.
- View patch is not RFC 6902. replace/add mean set, not array insertion; parent/path/template/permission protections remain.
- Checklist updates accept items[].id for item and items[].note for detail. highlight remains top-level. These aliases do not rewrite arbitrary source data.
- window.overview requires windowId; deviceId can be omitted. Inference occurs only after current account-wide publish authorization, checks owner and browser/device binding, and does not enumerate foreign targets. Explicit mismatches fail.
- preferences.update accepts requestId. Identical retries return the original receipt under fresh authorization; different input with the same key conflicts. expectedRevision still protects new requests.

No tools, groups, lifecycle semantics or annotation values change here.
