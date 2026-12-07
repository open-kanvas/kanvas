# Connect Kanvas and choose permissions

Kanvas reads authorized account/session state and writes views, settings, decisions and collaboration data. It does not generate AI images, audio or video, transfer money, or read the host’s conversation history or files. Supply only content needed for the requested operation.

## Setup

1. Open your Kanvas service in a browser and sign in. The hosted service is https://kanvas.host; development testing uses the separately authorized development environment.
2. In a supported MCP client, add the service’s HTTPS /mcp endpoint as a remote connector. Complete OAuth using your own account and inspect the requested access. A link is not an access grant.
3. Refresh or reconnect an existing connector after upgrading. Exactly four tools are exposed, without a compatibility dispatcher or separate read tool:
   - **Discover Kanvas** (kanvas_discover): documentation, schemas, templates and help only, including authenticated account-private template catalog documentation; no live session-state discovery.
   - **Operate Kanvas** (kanvas_operate): all reads and routine writes, including publishing, starting sessions, decisions and code-checked sign-in/pairing approvals. The tool and all its operations declare destructiveHint:false by the owner decision of 2026-12-07. Current authority and revision checks still apply; permanent content deletion uses Delete.
   - **Delete Kanvas content** (kanvas_delete): archive, restore and permanent removal. Destructive tool.
   - **Share Kanvas** (kanvas_share): access changes, invitations and publication to other people. Includes non-additive revocation/removal, so destructiveHint:true applies. External access effects are open-world.
4. Choose each tool’s permission in your client. Clients interpret annotations independently. The available allow/ask choices and prompts must be observed in the actual client. Routine work is permission-checked server-side; no automatic approval or always-safe behavior is promised.

## First use

Discover with {catalog:"operations",action:"search",query:"publish supplied text"}, then get an exact ID for its schema. Each result names its tool. Call that tool with {operationId,arguments}. The server refuses wrong-tool calls before dispatch. Authorized routing errors identify the right tool; inaccessible explicit targets may instead return a privacy-preserving authorization error.

For clients hiding discovery parameters, kanvas_operate supports {operationId:"kanvas.discover",arguments:{catalog:"operations",action:"get",id:"kanvas.publish"}}. This returns documentation only; it cannot execute nested operations. Current screens and recent sessions are reads through Operate: kanvas.devices.read and kanvas.sessions.list.

## Removal and access

Archive with kanvas.archive.create; restore with kanvas.archive.restore. Permanent kanvas.archive.delete requires every selected session, display or retained view to be archived already. A mixed or active selection is rejected atomically with ARCHIVE_FIRST; deletion never archives implicitly. All three operations use Delete. Assets, datasets, private templates, board messages, saved guidance, pins and monitor streams retain documented direct deletion behavior.

Client approval is separate from server authorization. Cross-account, selected-session, restricted-key, membership and revocation checks still apply. Code-based approvals retain existing checks. Full-account owner agents answer decisions with ordinary operations and agent attribution, not fabricated human presence.

## Directory and support

Privacy policy: /legal/privacy. Support: kanvas@open-kanvas.ai. Actual Claude tool visibility, permission labels and prompt behavior require an authenticated custom-connector acceptance check; schema tests alone do not establish them. Installing this release creates no reviewer account or directory submission.

## Accepted annotations and retention caveat

The owner accepted truthful potential-effect annotations while retaining the four tools and all operation placements. Discover is read-only/non-destructive/idempotent/closed-world. Operate is non-read-only/non-destructive/non-idempotent at tool and operation level; Delete and Share remain non-read-only/destructive/non-idempotent. Operate and Share are open-world; Delete is closed-world. MCP destructiveHint:false means only additive updates, not reversible work. The annotation decision is resolved; directory acceptance is not established. Actual authenticated Claude permission UX is owner testing after approved DEV deployment, not a circular predeployment gate.

Explicit decision-detail duration:null persists until dismissal. A never-dismissed persistent detail pins its associated decision beyond ordinary 30-day retention indefinitely; deadline resolution does not erase the retained detail. Do not promise ordinary 30-day erasure for these items. Access and dismissal remain reauthorized and account-scoped.
