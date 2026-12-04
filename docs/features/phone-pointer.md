# Phone remote pointer

Open a display on a signed-in or interactively paired phone, open **Display controls**, then **Use phone as pointer**. Choose a permitted display and a connected receiving screen in the same session. The target must also be open in a live Kanvas viewer: that viewer resolves the target, not the phone.

- **Mirror:** contain-fitted live miniature. Tap the image, not the letterbox. Native passive templates are supported. Remote/embedded or unsupported previews explicitly direct you to Trackpad rather than load third-party pages. Resource/URL/credential-bearing preview data is blocked before rendering. Currently fact, table, chart, number, code, text/markdown, checklist, clock/timer, quote and JSON previews.
- **Trackpad:** drag on the touch surface; lifting leaves the cursor there. Tap to mark, hold or double-tap to pin. No clicks or scrolling reach content.
- **Air prototype:** select Air to request motion permission immediately from that gesture. Hold toward the centre: the first usable finite reading centres automatically. Calibrate / recentre remains optional. Relative yaw/pitch changes move the cursor with smoothing and adjustable sensitivity. Recentre when it drifts. Denied/unavailable/missing readings offer Mirror/Trackpad. This does not locate a physical screen. Physical Android/iPhone sensor quality, permissions and latency remain device acceptance work.

## Security and lifecycle

Existing pointing permissions apply unchanged. Guests can target only their approved display with interaction enabled; view-only pairing/capture cannot originate pointing. A selected view-only TV can resolve only the authorized phone’s pending gesture. Disable, revocation, session end and view revisions invalidate requests. Every commit rechecks phone and resolver. Authenticated HTTP/CSRF accepts at most 40 updates and six commits per browser/session/second with a separate IP ceiling. Resolution expires after three seconds, bounded to 256 pending requests; rendered cursors bounded to 16 with six colours.

Movement uses existing browser SSE. It is never persisted, inserted in display history, placed in the semantic pointing queue, forwarded to agents or public sessions. Transport is excluded from request history and frontend request diagnostics. A phone heartbeat keeps a stationary cursor visible; disconnect, hidden phone, view change and teardown stop it. Target cursors expire within 2.5 seconds. Committed marks retain existing fade/pin and timestamped agent piggyback delivery.

Only tap/pin resolves on target DOM into existing semantic anchors. Expired/stale resolution rejects, never replays on new content. Resolution authority is sent only to the selected receiving stream and bound to its authenticated browser; compare-and-consume prevents concurrent duplicates. Resolver provenance is retained separately from the phone actor. Miniatures follow a bounded, ephemeral geometry snapshot of the selected target’s viewport, zoom and scroll. They are not screenshots: changing clocks, pagination or other unsynchronized renderer state can differ; Trackpad while looking at the actual screen is the precise fallback. Geometry older than four seconds disables Mirror.

## Verification

tests/core/remote-pointer.test.ts covers coordinates, orientation math (not hardware proof), authority, guest scope, revocation, stale requests, expiry and limits. tests/e2e/remote-pointer.spec.ts uses two real Chromium pages and touch pointer events: target semantic resolution, letterbox/rotation/CSS zoom, trackpad lift-off, selected read-only TV resolution, synchronized target zoom, permission fallback and mock orientation cleanup. Fixture end-to-end latency is local-browser evidence, never physical sub-100 ms assurance.

## Agent operations and native interface

Use kanvas.devices.read to select an authenticated owned phone device/window, then kanvas.pointer.read to discover permitted display receiver IDs and observe the command receipt. kanvas.pointer.control takes deviceId, windowId, sessionId, displayId, receiverId, action (enable/disable/mode/recentre), optional mode (mirror/trackpad/air), requestId and optional expectedVersion. No native enrollment identity is used: core registered-device/browser/window authorization is the interface for normal signed-in native wrappers too. Installation metadata is not authentication.

Accepted/pending is not applied. Remote Air always requires a phone gesture, even on platforms with no explicit requestPermission API; then it waits for a finite reading. Receipts distinguish pending-consent, waiting-motion, applied, refused and unavailable. Same requestId observes without issuing again. Commands expire in three minutes, revalidate authority and exact receiver, and a disconnected receiver must be rediscovered. No synthetic content clicks.

The tools:true Point button belongs to the live, ready display viewer and requires canPoint; it is not a second Point button in the phone remote surface or account overview. Source inspection does not establish the reported historical disconnect cause. Actual reconnect and setting changes are covered in browser fixtures. Hardware gyro/OS prompts and WAN reliability still need physical acceptance.
