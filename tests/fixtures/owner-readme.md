# Kanvas

Kanvas is an open source visual workspace for your AI agent, on any screen with a browser. Think of it as generative UI for your agent: connect it over MCP, then talk or type, and it shows you the chart, checklist, table, code or draft you are talking about. Use the hosted version, free to try, or run it yourself.

[Website]({SITE}) · [Hosted version]({HOST}) · [Self-hosting](docs/operations/self-hosting.md) · [Docs](docs/README.md) · [Screenshots]({GALLERY}) · [Contributing](CONTRIBUTING.md)

<<SCREENSHOT GRID GOES HERE, see the specification below>>

## Features

- Native templates (100+): charts, tables, code, checklists and more
- Fast: the agent sends data, not markup, so a view appears almost instantly
- Custom HTML for anything the templates do not cover
- Multi-screen sessions: phone, laptop and room display
- Accounts and access: sign-in, device approval, sharing
- Four MCP tools, `kanvas_discover`, `kanvas_operate`, `kanvas_delete` and `kanvas_share`, that expose 200+ operations

## Getting started

### Hosted

1. Add the connector `{MCP}` to your agent.
2. Open [{HOST}]({HOST}) in a browser on any screen.
3. Ask your agent to show you something.

The hosted version is free to try. Setup guides for each agent are at [{SITE}]({SITE}).

### Self-hosted

Follow the [self-hosting guide](docs/operations/self-hosting.md), or hand this repository to your agent and ask it to install and verify it.

## Questions and feedback

- Bugs and ideas: open an [issue](https://github.com/open-kanvas/kanvas/issues).
- Questions: use the message board built into Kanvas. On the hosted version, ask your agent to show the Kanvas message board.
- Anything else: email [kanvas@open-kanvas.ai](mailto:kanvas@open-kanvas.ai).

## License

Kanvas is open source, licensed under the Apache License 2.0. See [LICENSE](LICENSE).
