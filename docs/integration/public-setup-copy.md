# Proposed public website copy — four-tool connector

Repository artifact only. Integrate into the existing open-kanvas.ai connection/getting-started pages after owner-approved release; preserve the website's existing design, unrelated owner copy, privacy and support links. Do not publish this candidate while annotation decisions or actual Claude acceptance remain open.

## Connect your assistant

Open Kanvas and sign in. Add your service's HTTPS /mcp endpoint as a remote MCP connector in a supported assistant and complete OAuth with your own account. For the hosted service, use https://kanvas.host/mcp. Open https://kanvas.host in a browser on the screen where you want to display content.

Kanvas provides four tools:

- **Discover Kanvas** returns documentation, operation schemas, templates and help. It does not read your current sessions or perform tasks.
- **Operate Kanvas** reads authorized state and performs routine work, including non-additive changes: publishing supplied content, editing, navigation, session lifecycle and settings. Some requested operations can contact external URLs or render external resources.
- **Delete Kanvas content** archives, restores and permanently removes authorized content. Sessions, displays and retained views must already be archived before permanent deletion.
- **Share Kanvas** changes access, sends requested invitations and shares with others.

Choose permissions for each tool in your client. The client decides its prompt and always-allow behavior; these options do not replace Kanvas account, scope or membership checks. Existing connectors should refresh their tools after the upgrade. Former tool names are not compatibility aliases.

Ask the assistant to show a checklist, compare options or visualize supplied data. It can discover the relevant operation and use the tool named by that operation. Reading state also uses Operate; Discover is documentation only. Share a view only when you intend to grant access: a locator URL alone is not a permission grant.

Kanvas reads and writes authorized account and session data. It does not generate AI media, transfer money, or request your assistant's conversation history. Some supplied views load external resources. See the service privacy policy at https://kanvas.host/legal/privacy and contact kanvas@open-kanvas.ai for support.

## Claude-specific acceptance before publishing instructions

The owner must connect the candidate as an authenticated custom connector and record the four actual tool names, available permission choices and prompts for each class. Do not publish invented menu labels or promise that annotations alone produce a particular Claude permission UX. Directory submission and reviewer-account creation are separate owner actions.

Owner accepted truthful annotations with unchanged four-tool placements: Discover is read-only/non-destructive; Operate and every operation it routes declare destructiveHint:false by owner decision 2026-12-07; Delete/Share retain destructiveHint:true. Operate and Share are open-world. Existing authority and archive-first deletion safeguards apply; these facts are not an always-safe, automatic-approval or directory-compliance promise. Persistent never-dismissed decision details can retain their decision beyond30days indefinitely. Discovery includes authorized private-template documentation, not live session-state reads. Actual Claude permission UX remains owner testing after DEV deployment.
