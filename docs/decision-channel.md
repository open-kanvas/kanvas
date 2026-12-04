# Agent-driven decisions, holds and check-ins

No persistent Decisions/Needs-you control or on-screen answer UI remains. Arrivals use existing private toasts. kanvas.decision.show takes sessionId, displayId, optional itemId and durationMs (default 30 seconds, maximum 120 seconds). Without an item it shows up to five pending items; with one it shows extended details or retained outcome. It neither replaces content nor grants access. Quiet/list-only routing suppresses automatic notices, not explicit authorized show. Dismissed items can be shown again.

## Answers and authority

kanvas.decision.answer defaults to mode=autonomous. Current defaults, policy, acknowledger restrictions and matching key grant apply. Autonomous actors cannot approve their own items. Fallback agents remain available under these policies. Restricted keys never gain self-approval or human attribution.

For a human speaking to their agent, the human first explicitly authorizes that ACCOUNT agent in normal authenticated Settings → Decisions → Authorize a human-directed answer relay. Choose its connected-agent name. This fresh full-browser authorization is CSRF-protected, tied to one token/session, lasting 24 hours by default (maximum seven days). It can be revoked there. kanvas.decision.relay.grant is discoverable but an agent cannot authorize itself.

The authorized agent calls answer with mode=human-directed and directive containing the human instruction. This is distinct from autonomous fallback and may answer an item the account agent created. The record identifies human account AND recordedBy agent, with attribution=human-directed-relay: an explicitly trusted agent attests to an instruction, not independently verified speech/presence. A boolean human=true is rejected. Only the deciding human and session owner receive directive in reads; ordinary session readers retain existing question/outcome access without that private instruction. No outcome grants external execution authority.

Read reports per-item canAnswer and answerModes; aggregate canAnswer means some returned item can be answered. Human-directed answers still need a directive; all answers need current revision and a valid outcome. Agent-direction check-ins acknowledge only via expected agent checkpoint; stopping remains possible.

## Selected-member escalation

Membership alone does NOT authorize answers. The owner's explicit selection of an existing member in escalation defaults/policy delegates actually escalated items, not session ownership. No second owner-level grant is required. Selection, membership, policy and credentials are rechecked on every action. Clearing selection, deleting policy, removing membership or expiring credentials removes relevant authority immediately. Other items remain unauthorized. The member can explicitly authorize their own account agent; it relays only items the member currently may decide. Notification action tokens are not transferred. Dispatched external notifications cannot be recalled.

## Timing and polling

- Custom check-in titles are preserved.
- Interval successors are scheduled until availableAt, not immediately answerable. They become pending when due, with response window then grace. Fixed-time schedules advance by occurrence index, not later response deadline. Past-due points become eligible on the next sweep; no duplicate point is generated.
- Scheduled entries are not completed outcomes and count toward capacity limits. Creators can withdraw pending/scheduled items. Revoked creator authority cancels recurrence.
- Custom hold timeout appears in both deadline and settings.holdSeconds; assigned policies still prevent overrides.
- create.waitMs/read.waitMs allow up to 30 seconds outside the database lock, under a shared waiter cap. Read supports itemId plus afterRevision; changed/terminal items return immediately. Changes may wake waits early: inspect returned status and reuse bounded waits, not tight polling. Authorization rechecks after waiting. Outcomes also piggyback on successful agent calls.

Capture-only, paired/scoped display and native-view-only credentials receive neither private decision data nor private decision toasts. Native migration must use normal authentication; installation ID is not answer authority. Browser/transport tests are not hardware acceptance.
