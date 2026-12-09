# Kanvas tools and permissions reference

For a self-hosted installation, add your service’s HTTPS /mcp address as a remote connector in your MCP client and authorize it with your account. For hosted setup and troubleshooting, see the [connector guide](https://open-kanvas.ai/connector-guide).

## Choose permissions by tool

- **Discover Kanvas** (kanvas_discover) returns operation, template and help catalogs, schemas and examples. List what is visible, search ranked summaries, get an exact contract or resolve supplied arguments without executing them. Private template documentation requires authorization. Discover neither reads live session state nor performs operations.
- **Operate Kanvas** (kanvas_operate) reads authorized state and shows or updates content on your own screens: publish a view, update a checklist, navigate or change a theme. Discover the operation and schema first, then send its operationId and nested arguments. Publishing a new view keeps earlier views in session history. Content removal and access changes belong to Delete and Share.
- **Delete Kanvas content** (kanvas_delete) archives, restores or permanently removes authorized content. Permanent removal cannot be undone. See the archive-first rules below.
- **Share Kanvas** (kanvas_share) changes access or publishes to other people: membership, invitations, credential grants or revocations, and public-board writes. Sharing can remove existing access or replace published state. Account and owner authorization still apply. Reads use Operate.

Discover is read-only, idempotent, non-destructive and closed-world. The other three tools are not read-only or idempotent. Operate declares a non-destructive hint, while Delete and Share declare a destructive hint. Operate and Share can have external effects; Delete is closed-world. Clients decide which prompts to show: these annotations are not permissions and do not bypass authorization or revision checks.

## First use

Discover with {catalog:"operations",action:"search",query:"publish supplied text"}, then get an exact ID for its schema. Each result names its tool. Call that tool with {operationId,arguments}. The server refuses wrong-tool calls before dispatch. Authorized routing errors identify the right tool; inaccessible explicit targets may instead return a privacy-preserving authorization error.

For clients hiding discovery parameters, kanvas_operate supports {operationId:"kanvas.discover",arguments:{catalog:"operations",action:"get",id:"kanvas.publish"}}. This returns documentation only; it cannot execute nested operations. Current screens and recent sessions are reads through Operate: kanvas.devices.read and kanvas.sessions.list.

## Removal and access

Archive with kanvas.archive.create; restore with kanvas.archive.restore. Permanent kanvas.archive.delete requires every selected session, display or retained view to be archived already. A mixed or active selection is rejected atomically with ARCHIVE_FIRST; deletion never archives implicitly. All three operations use Delete. Assets, datasets, private templates, board messages, saved guidance, pins and monitor streams retain documented direct deletion behavior.

Client approval is separate from server authorization. Cross-account, selected-session, restricted-key, membership and revocation checks still apply. Code-based approvals retain existing checks. Full-account owner agents answer decisions with ordinary operations and agent attribution, not fabricated human presence.
