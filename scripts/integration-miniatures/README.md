# DEV all-template miniature integration matrix

Run ONLY when the parent owns the shared heavy-work lock. No installs, DB, deployment or source changes are performed.

```sh
cd /home/deploy/kanvas-20261202-integration
flock --close /tmp/kanvas-dev-build.lock env NODE_OPTIONS=--max-old-space-size=1536 PLAYWRIGHT_BROWSERS_PATH=/opt/kanvas/browsers EVIDENCE=/home/deploy/kanvas-20261202-evidence/integration/miniatures KANVAS_E2E_PORT=8896 node --import tsx scripts/integration-miniatures.mjs
```

The script starts/stops its own loopback-only Vite fixture, configFile:false (NO application proxy), uses existing node_modules/browser, and runs one Chromium context at a time. A 12-minute between-case budget and bounded waits guard against unbounded rendering. This is source qualification, not dist or public HTTPS acceptance.

## Scope and evidence

- Canonical TEMPLATE_IDS unioned with actual leaf schema discriminators and example keys; missing/invalid samples fail explicitly. No task-list alias substitution. The runtime determines the exact count (canonical consolidation may change it).
- Actual root FirstViewPreview, including IntersectionObserver, Miniature and Renderer with production MiniatureContext, production CSS and DEFAULT_CONFIG. Source canvas 1280x720 is intentionally the same on desktop and phone; the card viewport/input changes, as on root.
- All templates in desktop 1440x900 and Pixel 7 touch Chromium. No claims about physical phones/TVs or template interactivity.
- Video, website, iframe and retained web variant directly, in presentation, split-screen and nested-grid/presentation: exact static placeholder counts, zero iframe/audio/video elements, zero remote URL requests.
- Expanded canonical checklist hasDetail probe without detail: verifies no private detail fetch when root omits session/display identity.
- No API backend. Every request captured; external assets aborted. Only /api/map/config receives explicit offline config; map tiles aborted. All other unexpected/API/mutation requests are aborted AND fail the row. WebSockets, downloads, popups and navigation are failures. No cookies or auth seeded.
- Real HTML/device-preview/account-template sandbox srcdoc iframes are allowed only without scripts/same-origin permissions or src. They are NOT mistaken for remote iframe template mounts.
- Source hashes/head/status, complete fixture cases, every per-profile result/assertion/console/error/request and screenshots recorded beneath EVIDENCE. Reports checkpoint after every row. Failure does not silently skip later rows.

## Honest gaps

Canonical account-template example lacks expanded HTML and is explicitly qualified; a separate local expanded HTML case exercises content. Intentional live-data preview placeholders are labelled, not represented as authenticated/live coverage. Missing images, aborted external assets, HTTP errors and console warnings/errors qualify rows instead of being filtered out. A qualified row is only structural/security sanity with exact gaps, NOT successful external asset rendering. Exit 0 means all sanity/security assertions passed with no missing/invalid/unexecuted rows; qualified asset rows can remain. Read summary counts and matrix.json, not just exit status.

No browser run was performed by the author: parent must execute under the lock and review screenshots/errors before acceptance.

Author-only lightweight validation: Node syntax, TypeScript transpile diagnostics and actual schema import passed. Current integrated registry: 112 canonical IDs, 114 including retained web and account-template, 128 cases (256 profile rows); zero invalid/missing fixtures. The original 113+ count changed after canonical checklist consolidation. Browser assertions remain unexecuted until parent runs.
