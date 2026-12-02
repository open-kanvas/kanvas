# Kanvas

## Vision · working draft

1. Frictionless
2. Frictionless interface
3. Frictionless interface for AI
4. The best interface is no interface at all. Until we get there, there is Kanvas.
5. Nothing should stand between you and what you want to get done. The best interface is no interface at all. Just the right thing, at just the right moment. Always reducing the distance between intention and result. Minimal interface. Frictionless.

[The authoritative vision](src/shared/vision.ts) is our north star, not a claim that today’s product has reached it. The philosophy below describes Kanvas today.

Kanvas is your agent's screen: a visual surface for you and your AI agents, in any browser, at any size. There is no intelligence inside Kanvas; the agent decides what to show, and Kanvas renders it and reports back.

You talk or type to your agent, and the relevant thing appears on the screen: a chart, a checklist, a map, a code snippet, a plan, an email draft, a calendar. You react, it changes. The goal is the shortest time to clarity, like working through a problem with a colleague at a whiteboard.

## Get started · hosted Kanvas

[Hosted Kanvas](https://kanvas.host) is free to try.

1. **Connect your agent.** Add `https://kanvas.host/mcp` as a remote **HTTP MCP connector** in your agent’s connector settings. Follow its OAuth sign-in and consent flow. Use the same Kanvas account for the connector and your own browser. Your agent must support remote MCP; a repository link alone does not install a connector.
2. **Open a screen.** Open [https://kanvas.host](https://kanvas.host) in any browser—phone, laptop or TV—and follow the sign-in or screen-approval instructions. Leave that tab open. Approve a receive-only screen from your own account when prompted; never give an agent your sign-in code. A session link is not a public access grant.
3. **Ask for something useful.** Try “Use Kanvas to show these three options side by side” or “Show a chart of these numbers on my screen.” Supply the options or numbers in your agent conversation. It creates or reuses a session and puts the view on the connected screen. Then ask for a change: “Highlight the cheapest option” or “Show that as a table.”

**For agents:** discover the running instance’s current operations and schemas through `kanvas_discover`, then execute through `kanvas_call`. Start with the maintained getting-started help and authorized connected devices; use the returned environment URLs, session/display IDs and delivery receipts. Ask which screen only when the target is ambiguous. Do not claim “on screen” from a prepared receipt alone. See the [agent workflow](docs/integration/agent-workflows.md) and [live reference](https://kanvas.host/docs/reference).

**Prefer your own server?** Kanvas is open source. Follow the [self-hosting guide](docs/operations/self-hosting.md) for a fresh clone, Node.js 24+, PostgreSQL 15+, private configuration, first account and verification. For a public deployment, configure HTTPS and email sign-in, then use **your origin** plus `/mcp` for the connector and your origin for the browser. The hosted service is not required. [Contributing](CONTRIBUTING.md) covers local development and tests.

## What it looks like

Eight real renderer captures, using invented example content—not private accounts or mocked interface artwork. Four light and four dark views show different ways to think together.

<table>
<tr><td><img src="docs/images/comparison.webp" alt="Light comparison of three fictional travel options, with cost, journey time and trade-offs" width="440"><br>Compare alternatives side by side</td><td><img src="docs/images/chart.webp" alt="Dark bar chart comparing synthetic weekly counts" width="440"><br>See a pattern in supplied data</td></tr>
<tr><td><img src="docs/images/table.webp" alt="Light table of fictional project options with budgets and delivery dates" width="440"><br>Keep exact values readable</td><td><img src="docs/images/code.webp" alt="Dark syntax-highlighted JavaScript example" width="440"><br>Work through code together</td></tr>
<tr><td><img src="docs/images/itinerary.webp" alt="Light itinerary with a synthetic day plan, times and places" width="440"><br>Put a day in order</td><td><img src="docs/images/fact.webp" alt="Dark quick-fact view with one large, clear sentence" width="440"><br>One idea, readable across a room</td></tr>
<tr><td><img src="docs/images/recipe.webp" alt="Light recipe with invented ingredient quantities and preparation steps" width="440"><br>Follow a practical process</td><td><img src="docs/images/flowchart.webp" alt="Dark flowchart showing a simple draft, review and publish process" width="440"><br>Explain how the pieces connect</td></tr>
</table>

[Capture sources, reproduction and limitations](docs/images/README.md) · [More examples](https://open-kanvas.ai/#gallery)

## What is in this repository

The complete Kanvas application: the server, the web client and the agent-facing MCP interface, in one TypeScript package.

- Two MCP tools. Agents use exactly kanvas_discover and kanvas_call. Discovery lists, searches and explains; call executes any operation from a large built-in catalog (publish, patch, navigate, point, share, monitor, checklists, settings...). [Full operation reference](https://kanvas.host/docs/reference).
- Native templates. Charts, tables, code, maps, diagrams, itineraries, checklists, planners, signage, media and more, each with a schema the agent fills in. Templates are what make Kanvas fast: the agent sends data, not markup, so a view appears almost instantly. [Template guides](docs/templates/README.md).
- Custom HTML. For anything the templates do not cover, the agent can publish its own HTML, so Kanvas can show anything you like. It is slower to produce and less uniform, which is why it is the fallback, not the default.
- Multi-screen sessions. A phone, a laptop and a room display can each show a different view of the same session; views are retained and browsable.
- Accounts and access. Email sign-in, device approval, session permissions, sharing and invitations.

Kanvas does not run a language model, fetch your source data or listen to your microphone. Content is preserved as supplied and private unless you choose otherwise.

## How the code is organised

```text
src/server/ — Node server: HTTP app, domain model, PostgreSQL store, auth
src/server/mcp/ — the two tools, operation registry, discovery, guidance
src/client/ — React viewer, workspace and one renderer per template
src/shared/ — template schemas, types and the help catalog used by both
docs/ — architecture, integration, operations, templates
tests/ — unit (vitest), MCP contract and end-to-end (playwright)
```

A template lives in three places: its schema in src/shared/view-schemas.ts, its renderer in src/client/renderers/, and its help entry in src/shared/help.ts. Start there to add or change one.

## Run it

Self-hosting needs Node.js 24+, PostgreSQL 15+ and a public HTTPS origin. Follow [docs/operations/self-hosting.md](docs/operations/self-hosting.md), or hand this repository URL to your agent and ask it to install and verify it.

## Contribute

Kanvas has a deliberate philosophy: a light visual surface with no intelligence inside, native templates first, built for low-latency, live interaction between a person and their agent. Before proposing a feature, read the yardstick in [CONTRIBUTING.md](CONTRIBUTING.md). We want Kanvas to stay lightweight, so we are careful about changes that add intelligence or logic that belongs in the agent. New and better templates are the most welcome kind of contribution.

[CONTRIBUTING.md](CONTRIBUTING.md) covers local development and tests. Documentation map: [docs/README.md](docs/README.md). Security policy: [SECURITY.md](SECURITY.md).

Schemas are always taken from the running instance at /docs/; release identity lives in package.json and /readyz (deployment packages may also provide /version.json).

## License

Kanvas is licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE). Third-party code, data and assets retain their own terms; see [NOTICE](NOTICE) and the [complete licence index and unresolved rights](docs/licenses/README.md). "Kanvas" and the Kanvas logo are trademarks of the project and are not covered by the license.
