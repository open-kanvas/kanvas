# Playback in picture in picture

Address `kanvas.video.control` to the **source display**, whether a browser shows
that display directly or through an inset. The host remains on its current view.
The same native-video and supported-embed player controls handle play, pause,
seek, skip, restart, mute/unmute, volume and rate. Fullscreen and autoplay remain
subject to the receiving browser's permissions. The inset stays non-interactive.

Authenticated host receivers read playback through their existing inset content
endpoint and acknowledge through the host/source relationship. A display-paired
receiver does not gain general access to the source display. Capture-only and
anonymous public-session views do not consume playback commands. Detaching,
revoking access, replacing the source view, expiry and holds prevent subsequent
command delivery/acceptance. A host hold suppresses its inset commands; a source
hold rejects new playback commands.

A command stays deliverable to all current direct/inset receivers until its
original 30-second expiry, unless a newer command replaces it. Each mounted
player deduplicates command IDs. This is bounded command fanout, not persistent
playback synchronization: a newly mounted receiver may execute the latest command
within that window, but does not replay a backlog.

`applied` means **a receiving browser** acknowledged its actual native media API
result or provider state; it is not a guarantee that every screen applied it.
The first terminal receipt remains stable under duplicate acknowledgments. An
iframe loading or a provider command being sent is not an acknowledgment.
Provider refusal, blocked gestures and expiry remain visible through
`kanvas.video.status`. No external-provider availability is implied by the local
protocol-fixture regression tests.
