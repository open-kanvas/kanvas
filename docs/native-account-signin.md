# Native apps use normal full-account sign-in

The Android/TV app is a thin WebView wrapper. Root overview and retained session
navigation are ordinary core routes. There is no NativeHome, native account
pairing, restricted scope, session selector or independent native-view cookie.

Sign-in codes requested with the app's KanvasNative/1 user-agent marker can only
be approved for full account access. The untrusted marker restricts approval
choices; it never authenticates a requester. Approval requires normal owner
metadata readback, explicit confirmation and one-use review. Persisted browser
cookies retain ordinary idle/absolute deadlines. Old native enrollments are NOT
upgraded: independent view cookies no longer authenticate; return to normal sign-in.

## Identification is not authentication
App bridge metadata: persistent private installation UUID, app name and model.
Existing device registration hashes installation ID with authenticated account ID.
A stable app window ID avoids extra windows on restart. Separate Chrome storage
remains separate: no hardware fingerprinting or cross-browser/account merging.
Metadata is unverified; never use it as proof of hardware or account authority.

## Narrow native capabilities
After real full-account sign-in, POST /api/native/enroll attaches a P256 key to
that exact browser record with CSRF. Same-browser/key retries are idempotent.
No one-year independent authority. currentNative checks bound browser account,
full scope, existence and every expiry limit, without renewing its lifetime.

Challenge/prove HTTP sends the actual persisted browser cookie AND a one-use
nonce/purpose/body-bound signature. A different account, another browser session,
missing/expired/revoked cookies or copied installation ID cannot use the capability.
Only settings, TV startup preference, push registration, notification action and
sharing are allowed. No bootstrap; native calls never mint/renew browser cookies.
Provider dispatch and action/share consumption revalidate current authorization.
Provider setup and real hardware acceptance are separate gates.

kanvas.app.auth.list lists normal app sign-ins/unverified metadata by public ID.
kanvas.app.auth.revoke revokes one/all app sign-ins, normal browser access and
bound capabilities together; ordinary browsers/OAuth credentials are unaffected.
Existing kanvas.browser.auth.list/revoke also covers app browser sign-ins.

Legacy cleanup is explicit per-ID DELETE /api/native/devices/:id. It disables
only that enrollment; no automatic upgrade, account deletion or feedback closure.
