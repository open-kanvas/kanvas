# Agent-driven decisions, holds and check-ins

No persistent Decisions/Needs-you control or on-screen answer UI remains. Arrivals use existing private toasts. kanvas.decision.show takes sessionId, displayId, optional itemId and durationMs (default 30 seconds, maximum 120 seconds), or durationMs:null to stay until dismissed. Without an item it shows up to five pending items; with one it shows extended details or retained outcome. It neither replaces content nor grants access. Quiet/list-only routing suppresses automatic notices, not explicit authorized show. The requested display duration is independent of the decision deadline: expiry/answer updates the visible status without closing explicit details. Persistent details survive reconnects, until account-wide dismissal (or loss of access/session/item retention). Dismissal on one receiver hides the same decision detail group on all receivers for that account. A later explicit show opens a fresh group. Arrival notices keep their brief lifecycle.

## Answers and authority

kanvas.decision.answer is an ordinary operation. A currently verified full-account owner credential with publish scope can answer any item in that owner's session, including an item it created. It records the authenticated **agent**, not a claimed human. No additional grant or fresh-browser step is required. Revocation, expiry, OAuth scope and account ownership are checked on every call, including retries.

Session-restricted account tokens do not gain this full-account authority. Delegated session keys retain current defaults, matching policy, acknowledger restrictions and explicit answer grants, and cannot answer their own items. Policy editing/granting remains owner-browser controlled. Self-reported human flags, directives, actors and answer modes are not accepted.

Read reports per-item canAnswer; aggregate canAnswer means some returned item can be answered. Every answer needs the current revision and a valid outcome. Agent-direction check-ins acknowledge only via the expected agent checkpoint; stopping remains possible. No outcome grants external execution authority.

## Selected-member escalation

Membership alone does NOT authorize answers. The owner's explicit selection of an existing member in escalation defaults/policy delegates actually escalated items, not session ownership. No second owner-level grant is required. Selection, membership, policy and credentials are rechecked on every action. Clearing selection, deleting policy, removing membership or expiring credentials removes relevant authority immediately. Other items remain unauthorized. The selected member’s verified full-account agent can answer only items the member currently may decide, with truthful agent attribution. Notification action tokens are not transferred. Dispatched external notifications cannot be recalled.

## Timing and polling

- Custom check-in titles are preserved.
- Interval successors are scheduled until availableAt, not immediately answerable. They become pending when due, with response window then grace. Fixed-time schedules advance by occurrence index, not later response deadline. Past-due points become eligible on the next sweep; no duplicate point is generated.
- Scheduled entries are not completed outcomes and count toward capacity limits. Creators can withdraw pending/scheduled items. Revoked creator authority cancels recurrence.
- Custom hold timeout appears in both deadline and settings.holdSeconds; assigned policies still prevent overrides.
- create.waitMs/read.waitMs allow up to 30 seconds outside the database lock, under a shared waiter cap. Read supports itemId plus afterRevision; changed/terminal items return immediately. Changes may wake waits early: inspect returned status and reuse bounded waits, not tight polling. Authorization rechecks after waiting. Outcomes also piggyback on successful agent calls.

Capture-only, paired/scoped display and native-view-only credentials receive neither private decision data nor private decision toasts. Native migration must use normal authentication; installation ID is not answer authority. Browser/transport tests are not hardware acceptance.
