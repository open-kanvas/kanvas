# Connect Kanvas and choose permissions

Kanvas reads authorized account/session state and writes views, settings, decisions and collaboration data. It does not generate AI images, audio or video, transfer money, or read the host’s conversation history or files. Supply only content needed for the requested operation.

## Setup

1. Open your Kanvas service in a browser and sign in. The hosted service is https://kanvas.host; development testing uses the separately authorized development environment.
2. In a supported MCP client, add the service’s HTTPS /mcp endpoint as a remote connector. Complete OAuth using your own account and inspect the requested access. A link is not an access grant.
3. Refresh or reconnect an existing connector after upgrading. Exactly four tools are exposed, without a compatibility dispatcher or separate read tool:
   - **Discover Kanvas** (kanvas_discover): documentation, schemas, templates and help only, including authenticated account-private template catalog documentation; no live session-state discovery.
   - **Operate Kanvas** (kanvas_operate): all reads and routine writes, including publishing, starting/ending sessions, decisions and code-checked sign-in/pairing approvals. Includes non-additive session ending and settings replacement; its current destructiveHint:false is unresolved, not a non-destructive guarantee.
   - **Delete Kanvas content** (kanvas_delete): archive, restore and permanent removal. Destructive tool.
   - **Share Kanvas** (kanvas_share): access changes, invitations and publication to other people. Includes non-additive revocation/removal; its current destructiveHint:false is unresolved. External access effects are open-world.
4. Choose each tool’s permission in your client. Clients interpret annotations independently. Setting Operate to always allow is intended to avoid routine prompts, while Delete and Share can remain approval-gated. This is not a guarantee of Claude or another client’s UI behavior.

## First use

Discover with {catalog:"operations",action:"search",query:"publish supplied text"}, then get an exact ID for its schema. Each result names its tool. Call that tool with {operationId,arguments}. The server refuses wrong-tool calls before dispatch. Authorized routing errors identify the right tool; inaccessible explicit targets may instead return a privacy-preserving authorization error.

For clients hiding discovery parameters, kanvas_operate supports {operationId:"kanvas.discover",arguments:{catalog:"operations",action:"get",id:"kanvas.publish"}}. This returns documentation only; it cannot execute nested operations. Current screens and recent sessions are reads through Operate: kanvas.devices.read and kanvas.sessions.list.

## Removal and access

Archive with kanvas.archive.create; restore with kanvas.archive.restore. Permanent kanvas.archive.delete requires every selected session, display or retained view to be archived already. A mixed or active selection is rejected atomically with ARCHIVE_FIRST; deletion never archives implicitly. All three operations use Delete. Assets, datasets, private templates, board messages, saved guidance, pins and monitor streams retain documented direct deletion behavior.

Client approval is separate from server authorization. Cross-account, selected-session, restricted-key, membership and revocation checks still apply. Code-based approvals retain existing checks. Full-account owner agents answer decisions with ordinary operations and agent attribution, not fabricated human presence.

## Directory and support

Privacy policy: /legal/privacy. Support: kanvas@open-kanvas.ai. Actual Claude tool visibility, permission labels and prompt behavior require an authenticated custom-connector acceptance check; schema tests alone do not establish them. Installing this release creates no reviewer account or directory submission.

## Release holds and retention caveat

This candidate is not release-approved. MCP destructiveHint:false means only additive updates, not reversible work. Operate lifecycle/settings changes and Share revocations conflict with the current false annotations; truthful aggregate metadata or narrower behavior requires an explicit owner decision. Operate also reaches external URLs/resources, so its openWorldHint:true needs owner approval. Resolving the latter alone is insufficient. No client allow behavior or directory acceptance is guaranteed.

Explicit decision-detail duration:null persists until dismissal. A never-dismissed persistent detail pins its associated decision beyond ordinary 30-day retention indefinitely; deadline resolution does not erase the retained detail. Do not promise ordinary 30-day erasure for these items. Access and dismissal remain reauthorized and account-scoped.
