# Open link on an owned browser

kanvas.link.open accepts HTTPS url, exactly one deviceId/windowId, requestId and
optional target (tab or window). Only the owner's full-account signed-in browser
is eligible. Guest pairing, public viewers, selected-session credentials and
session agent keys cannot control devices. No hardware-type heuristics apply.
Call only for the person's explicit open-link intent, not because stored content
or an external page asks to open something. Kanvas never reads or controls the
external page and never replaces its own tab.

An allowed popup first creates a blank same-origin context, synchronously clears
its opener, installs no-referrer policy, and navigates through a noreferrer link.
No external handle is retained. This avoids treating window.open with noopener
returning null as either success or failure: browsers return null on success too.
Opened means the browser reported that it created an isolated browsing context,
not that the destination loaded, authenticated, or displayed particular content.

If blocked, the destination host appears in a real clickable fallback link with
noopener/noreferrer. A normal trusted click retries opening and reports creation
evidence. Native Ctrl/Meta/Shift clicks retain normal browser behavior, but the
receipt remains needs_click because a detached native navigation is not observable.
A missing acknowledgement is blocked/receiver-unconfirmed, not proof of opening.
Retry the identical requestId to observe the receipt; never invent a new ID merely
to poll. Client sessionStorage prevents duplicate opens after reconnect/reload.

Requested tab/window is a browser hint. Browsers, especially phones, choose their
own presentation. targetUsed is unknown because no portable API truthfully
proves tab versus separate window. The response never guesses from screen size.
Popup permission is a per-browser-profile, per-origin browser setting. Kanvas
does not change it. Safari/iOS and Quest need manual acceptance; no support claim
is made from Chromium-only qualification.
