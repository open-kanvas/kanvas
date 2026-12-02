# Documentation images

The README uses eight real Kanvas renderer captures, not illustrative HTML copies or generated UI. All content is synthetic and checked into [the fixture source](../../scripts/readme-captures/views.ts). No private account, sign-in screen, account identifier, network image, map tile, or customer data is used.

| File | Renderer | Theme | Purpose |
| --- | --- | --- | --- |
| comparison.webp | comparison | light | Three invented travel choices |
| chart.webp | chart | dark | Synthetic weekly counts |
| table.webp | table | light | Fictional community projects |
| code.webp | code | dark | Original small JavaScript example |
| itinerary.webp | itinerary | light | Invented Saturday plan |
| fact.webp | fact | dark | One large sentence |
| recipe.webp | recipe | light | Original coffee instructions |
| flowchart.webp | flowchart | dark | Draft, review, refine, publish |

## Reproduce

Install the repository dependencies and a matching Playwright Chromium in a development environment. Run `node --import tsx scripts/capture-readme.mjs` with `PLAYWRIGHT_BROWSERS_PATH` pointing to the existing browser cache and `EVIDENCE` to a private output directory. It starts Vite only on loopback port 8895, mounts the actual Renderer inside the normal viewer-shell/theme classes with the application stylesheet, validates the view schemas, waits for renderer readiness and bundled fonts, blocks non-local requests, and saves 1440 × 900 PNG frames. It stops browser and server on exit. No database or signed-in account is needed. The ninth private capture checks the actual visual-help philosophy page and is not used as a README illustration.

Use FFmpeg’s Lanczos resize to 1200 × 750, then libwebp quality 88, compression level 6 (one thread). The README images are complete frames, not crops or retouched compositions. On shared small hosts serialize browser/test/build work with the host build lock and a 1536 MiB Node heap; use one worker.

These views deliberately avoid checklist, settings, account/session galleries and picture-in-picture, which may change independently. They are stable baseline renderer examples, not claims about unbuilt UI. When shared renderer styles or display defaults change, rerun all captures against the integrated source before representing them as that release. Explicit per-view theme/title/caption/control settings make the examples reproducible.

The former four numbered PNGs remain as historical assets; they are no longer featured in the README. No new third-party artwork is redistributed. Existing font/code licensing remains covered by the repository licence inventory.
