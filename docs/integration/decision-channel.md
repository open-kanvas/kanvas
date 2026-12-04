# Cooperative decision channel

Kanvas stores questions and outcomes. It never executes, blocks, pauses or stops the external agent. A caller must read and honor receipts; revoked keys only lose Kanvas access.

## Handoff

1. Owner creates a separate job policy in account settings (signed-in owner browser): name, plain-language rules, fixed settings. This list is **not** the saved guidance library. Kanvas does not execute rule text.
2. Create a lifetime-bounded session agent key. Owner, from their signed-in browser (not an OAuth agent), calls kanvas.decision.policy.grant with sessionId, keyId, policyId, and optional mayAnswer (false unless explicitly set). The result includes the policy and concise handoff instructions. Restricted keys cannot assign policies.
3. Give the sub-agent its endpoint, key, policy rules and explicit safe-notification instructions. It calls kanvas.decision.create with kind decision/hold/checkin, sessionId, requestId, title. Optional preview/options are plain text. Holds/check-ins have no options.
4. Read kanvas.decision.read; withdraw your own pending item with expectedRevision. Create may wait up to 2 seconds outside the DB transaction; at most 32 waiters. Inspect decisionOutcomes on subsequent successful restricted-key operations. Receipts repeat rather than disappearing in a lossy queue; de-duplicate by item ID/revision. No thread per wait.

HTTP equivalents: /api/sessions/:id/decisions, and /:itemId/answer, /withdraw, /checkpoint. Auth: supplied Bearer session key or signed-in browser+CSRF. Owner browser answers; shared/public display does not acquire answer authority. Options use outcome answered with exact option as value. Free answer max 2,000 characters. CAS/request IDs protect racing answers/retries.

Agents may answer by default **within existing authority**. A restricted reviewer additionally needs an owner-created mayAnswer grant for the same policy/session. It cannot approve its own item, mint a grant, change defaults, or gain any external capability. Account off-switch/current grant/policy checks also apply to queued items. Owner agents can answer other actors through existing scoped tokens. Attribution comes from authenticated credentials, never client-supplied actor fields.

## Check-ins

Human direction defaults to paused when unanswered; agent direction becomes stalled when its progress report is missed. A grace deadline reminds once and surfaces the named escalation contact. Explicitly granted trusted escalation agent receives a bounded item/revision receipt on its next call; it receives bounded question/preview/policy context and must answer within matching policy, never assume external approval. No external contact directory or autonomous messages to arbitrary people: named-person escalation is an owner notification displaying that contact name. Reminder occurs at the deadline; escalation occurs halfway through the grace window, before the terminal outcome.

kanvas.decision.checkpoint reports creator agent heartbeat (not self-approval). Schedule accepts {mode:interval,seconds}, {mode:times,times:[epochMilliseconds...]}, or {mode:checkpoints,names:[...]}. Acknowledgement schedules next occurrence. Checkpoint creators must declare the first named checkpoint. Human checkpoint callers declare the next named checkpoint after the current one is acknowledged. Missed/stopped series never silently resumes. Agent reports recur using expected-report interval. Routine acknowledgements collapse in log; exact retained records still contain actor/time.

Deadlines are persisted absolute times. App sweeps once/second and re-evaluates on reads/answers including after restart. No OS scheduler. Default hold expiry releases; decision expiry expires; outcomes advisory only. Limits: 100 pending/session, 1,000 retained/session, 30 days, 50 policies/account. Retry receipts bounded by retention; do not rely on retry IDs after 30 days.

## Delivery and privacy

Account defaults map quiet/normal/urgent to list/notice/push. Quiet hours explicit UTC; equal start/end disables, urgent bypasses. Notice uses active displays without replacing view; no connected display falls back to browser push. Best effort never evidence of a human answer.

Notification content must be explicitly supplied (notification title/body) and allowed by account/policy. Never copied from question/preview/rules. Limits: title80/body240; obvious credential patterns rejected. No filter guarantees arbitrary prose is nonsensitive: orchestrator must supply safe lock-screen summaries. General kanvas.notifications.send supports explicit bounded content and urgency. Browser notifications offer supported actions with a five-minute browser/item/revision/action-bound opaque proof; the service worker additionally obtains current signed-in CSRF and the server revalidates owner/browser access. Failure opens the same-origin review view. No unauthenticated answer URL. Native lock-screen actions need separately validated expiring/revocable device/item/action-scoped proof; owner tokens never in notifications.

Fixed owner policies reject caller timeout/schedule overrides. Policy allowedAcknowledgerIds narrows eligible agent IDs (owner device remains available). Optional settings accept null to clear. Time points must be strictly increasing; checkpoint successors are deterministic and cannot fan out on retries. Account policy mutation requires the signed-in full owner browser, not OAuth agent credentials. Retry receipts capped at 2,000/session; key read/write budgets also apply.

Answer grants require the owner’s current full browser session and fresh sign-in. OAuth agent credentials cannot mint answer authority even if they can publish or create keys. Notification content opt-in also gates the general send operation. Browser inline actions reserve the review window synchronously for reliable fallback; this may open the app while recording the answer. Revocation cannot recall a notification already dispatched to a provider.

Account settings also exposes owner-only assignment of an existing session/key ID to a policy, with an explicit answer-permission checkbox (off by default). Reassign with the checkbox off to revoke answer authority. Expired/revoked/foreign keys reject; recent owner authentication is required.
