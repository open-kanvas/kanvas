# Durable screen-only native TV grants

A third-party TV must never receive an owner's browser sign-in. Use existing screen-code/QR approval on the owner's own phone/browser, then enroll the TV key from that narrowly scoped temporary screen.

## Explicit enrollment
1. TV: complete ordinary screen pairing, open App & device, choose Pair this installation. Compare installation ID with the owner's Native devices list.
2. Owner's own freshly signed-in browser: Authorize durable screen and confirm exact installation. This creates a NEW finite365-day screen-only grant for the same P256 installation key. It never extends the temporary browser/native grant.
3. Keep foreground TV open. Signed settings discovers replacement ID for ten minutes. TV binds it, clears temporary browser cookie with existing native bridge, and proves key for separate native read-only viewer cookie. No owner credential is sent.
4. Revoke original temporary grant independently. If discovery expires, revoke unclaimed durable grant and explicitly authorize again while temporary pairing is valid. No silent expired-pairing renewal.

## Stable target and revocation
Owner selects owned session/display and confirms Retarget. Fresh full-browser authentication, CSRF, confirm:true and expectedVersion required. Retarget preserves durable ID/key/original expiry. Foreground TV checks signed settings every five seconds and follows current target. Reopening restores key-based access. No Android binary changes required.

Each proof/view/retained-principal use rechecks account/grant existence, expiry/revocation, active session ownership, display existence and binding. Missing target never becomes account-wide. Owner may retarget an invalid old target but cannot resurrect revoked/expired grant. Retained principals have targetVersion; same-session other-display retarget invalidates old stream authority. Retarget/revoke emit invalidation.

Screen has no publishing/account/capture/agent authorization/sharing/push-registration/decision-answer authority. One-hour native cookie needs fresh key proof; 365-day grant is independent from owner browser and temporary pairing.

## Routes
- POST /api/native/devices/:temporaryNativeId/authorize-screen {confirm:true}
- PATCH /api/native/devices/:durableNativeId/target {sessionId,displayId,expectedVersion,confirm:true}
- Existing DELETE /api/native/devices/:id or account-wide native revocation
- Signed settings adds optional replacementDeviceId; durable settings scope durable-screen, current target, targetVersion

Authorization/retarget/revocation audited without key/cookie secrets. Installation listing reports scope/current target, not fabricated online/browser-render acknowledgement.

## Acceptance boundaries
Real browser owner UI/API/cryptographic proof uses protocol bridge substitute, NOT Android hardware. Unchanged private DEV APK implements all used operations. Physical TV/Android startup/Dpad/QR/lockscreen/share acceptance remains. Authorized Firebase app/server configuration absent; no cloud resources provisioned. HDMI-CEC separately deferred.

## Native display receiver integration

Native cookie stays read-only for general application routes. Two existing pointer receiver POST shapes are admitted only with exact same Origin, native cookie freshly validated, and opaque live SSE receiver ID belonging to that native installation, session/display and targetVersion. Geometry and semantic resolution only; no pointer move/initiation, owner commands, policy/decision APIs or general write access. RemotePointing compares native identity explicitly, never undefined browser IDs. Original initiating phone authority and selected receiver current display are rechecked before semantic commit. Stream close removes receiver capability.

PiP GET allowlist admits only host picture-in-picture and its monitor-stream endpoint. Parent's PiP domain helper attachedPictureSource must enforce current host access, noncapture, existing same-session attached source and no recursive PiP. No direct arbitrary source fetch or PiP mutation/acknowledgement POST added.

Native notification dispatch uses DecisionChannel.notificationCurrent from ea5be7e+ (which calls mergeDecisionSettings); older canonical implementations fail closed. Revalidated before per-device envelope and immediately before provider invocation; current contentAllowed controls privacy. This branch intentionally does not duplicate canonical creator/policy/quiet-hour logic. Parent must merge latest decision branch before native-decision integration test; no member-audience native action/token fanout introduced.
