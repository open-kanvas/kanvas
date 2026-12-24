# Knitting chart

Runtime template ID: `knitting`.

A colour chart for knitting along with both hands busy: the pattern, one highlighted row, and how many stitches of each colour come next in that row.

## Contract and boundaries

`rows` holds the chart as drawn, top row first, with one character per stitch (up to 80 stitches and 200 rows). `colours` maps each character to a hex colour. A character without a colour is left empty. `row` is the highlighted row, and row 1 is at the bottom, where the knitting starts.

The pattern is exact source: it is never redrawn, smoothed or corrected. Counts are read from left to right in the chart. No shaping, repeats, gauge, yarn estimate or pattern lookup is implied.

`kanvas_operate` with `operationId:"kanvas.knitting.row"` moves the highlighted row: `move:"next"`, `move:"back"`, or `move:"to"` with `row`. It stops at the first and last row, and repeating the same `requestId` never skips a row. It needs publish access and does not work on a held display.

Read `kanvas_discover` with `catalog:"templates", action:"get", id:"kanvas.template.knitting"` for `knitting` before constructing a prepared view. It returns the exact same schema used by `kanvas_operate` with `operationId:"kanvas.view.validate"` and nested `arguments` and publishing.

## Illustrative example

```json
{
  "version": 1,
  "template": "knitting",
  "data": {
    "name": "Small check",
    "rows": ["rwrw", "wrwr", "rwrw", "wrwr"],
    "colours": { "r": "#b3262b", "w": "#f3ead9" },
    "row": 2
  }
}
```

Examples are illustrative, not evidence. Shared source, security and delivery behavior is in [implemented rendering](../display/implemented-rendering.md). [Template index](README.md).
