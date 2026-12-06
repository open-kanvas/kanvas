# Session overview

Runtime template ID: `overview`.

An interactive gallery of retained views across the selected displays. A **view** is one retained content state; a **display** is the independent receiving surface.

## Contract and boundaries

Uses service history, not agent-reconstructed content. Includes current indicators, original revisions, full wrapped titles, timestamps and type. The evening update renders real miniatures of retained content with the normal template renderer, loaded only near the viewport. Previews are inert, have no autoplay, and fit within wider cards. Session controls use a nonrecursive placeholder. The selected-history endpoint and protected assets remain session/display scoped; it does not fetch complete datasets or hidden presentation slides.

These are live renderings of retained source, not historical screenshots of a physical display. Current appearance/media may differ from the original rendering. Clicking **Show this view** navigates the original display through its revision-safe history API; editor authority is required. All retained active entries are available without a per-display or gallery-entry cap. The fixed1000-view session cap refuses new publications; start a new session. Navigation consumes no publication slot and publishing from the past preserves forward history. Explicit archives and prior-release archived rows remain recoverable separately; they are not silently reactivated.

Read `kanvas_discover` with `catalog:"templates", action:"get", id:"kanvas.template.overview"` for `overview` before constructing a prepared view. It returns the exact same schema used by `kanvas_operate` with `operationId:"kanvas.view.validate"` and nested `arguments` and publishing.

## Illustrative example

```json
{
  "version": 1,
  "template": "overview",
  "data": {
    "order": "oldest",
    "showPreviews": true
  }
}
```

Examples are illustrative, not evidence. Shared source, security and delivery behavior is in [implemented rendering](../display/implemented-rendering.md). [Template index](README.md).

## Native slide sorter

Home opens the native session overview. It groups lazy, inert retained previews by original display and retains a global chronological position label. The live revision is marked per display. Shared source views appear under each display's own retained history, not as claims of one physical screen. Small collections use bounded cards; up to 48 entries fit one responsive page before pagination. On a phone the grid uses two columns. Selecting a card browses that retained state locally; End returns to the live publication stream. This differs from a published overview's editor-authorized Show action, which changes its target display.
