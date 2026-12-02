# Home: the root sessions overview

Home, home page and home screen mean the signed-in application root (/). /start and /home redirect there. Loading or registering an account browser no longer creates a Home session. Old account-entry records and their personal history are preserved; old account-mode views read as a neutral moved-home notice, not a second sessions list. Receive-only screen enrollment creates a blank explicitly approved screen session, never an account overview or account access.

Root cards show every display, with the first retained nonempty view as a stable anchor. Authorized full view payloads are returned for the current 50-session page, and real miniature renderers mount only near the viewport. Video, website, web and iframe leaves are static cards, including within presentations/split screens. No screenshot service is used. Multi-display sessions label each miniature; single-display labels are omitted. Current activity still orders sessions. Permission checks precede payload retrieval; asset endpoints retain their current access checks.

Use kanvas.window.overview to send one owned online window home, with deviceId, windowId, expectedVersion and stable requestId. A pending receipt is not proof of paint. No sibling window or content changes.

The overview template is a retained session gallery, grouped vertically by display. showMetadata defaults false; optional metadata is compact, pagination is anchored at the bottom, and navigation.control/read provide actual pages (48 retained views per page). No Home or Sign out row is embedded in the gallery.
