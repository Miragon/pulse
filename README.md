# Pulse

[![npm](https://img.shields.io/npm/v/@miragon/pulse-cli?label=npm%20pulse-cli)](https://www.npmjs.com/package/@miragon/pulse-cli)
[![VS Code Marketplace](https://img.shields.io/badge/VS_Code_Marketplace-install-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=miragon-gmbh.pulse-cockpit)
[![Open VSX](https://img.shields.io/open-vsx/v/miragon-gmbh/pulse-cockpit?label=Open%20VSX)](https://open-vsx.org/extension/miragon-gmbh/pulse-cockpit)
[![Server image](https://img.shields.io/badge/image-ghcr.io%2Fmiragon%2Fpulse--server-2496ED?logo=docker&logoColor=white)](https://github.com/Miragon/pulse/pkgs/container/pulse-server)
[![CI](https://github.com/Miragon/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Miragon/pulse)](LICENSE)

![Pulse by Miragon AI: your process engine in your AI chat, your terminal and VS Code. The card shows the deployed Order fulfillment process with instance and incident counts on its tasks, and its running instances](docs/assets/listing/pulse/cover.png)

Pulse shows you why a process instance on your Camunda 7, CIB seven or Operaton engine is stuck,
and lets you fix it from your AI chat, your terminal or VS Code. Below 1.0: pin the version
([changelog](CHANGELOG.md)).

## Why

Finding out why an order is stuck usually means a cockpit, a few REST calls and a log. Pulse
brings the engine to where you already work.

## What you get

- **One question, one answer.** Ask why an order is stuck and get the incident, the diagram and
  the root cause.
- **Your whole fleet.** Several engines side by side, as profiles in one format all three clients
  read, with a default engine and an override per question in your AI chat.
- **Safe by default.** In your AI chat Pulse only reads until you allow more, the CLI previews a
  change with `--dry-run`, and VS Code changes only a local engine until you allow more.
- **Nothing to install in the engine.** Every figure comes from the engine's own REST API: no
  plugin, no metrics store.

![An order is stuck: the AI chat shows the incident at Charge payment with its expired card and suggests a pulse command; the terminal opens and runs it, then opens VS Code, where the card expiry is fixed and the retried task lets the order move on](docs/assets/demo.gif)

## The clients

Three clients work on the same engines; pick the one that fits where you work.

| Client                                  | Where it runs                            | Install                                                                                                                                                                                   | Status  |
| --------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| [MCP server](apps/mcp-server/README.md) | Claude, ChatGPT and other AI assistants  | [`ghcr.io/miragon/pulse-server`](https://github.com/Miragon/pulse/pkgs/container/pulse-server)                                                                                            | Pre-1.0 |
| [CLI](apps/cli/README.md)               | Your terminal, scripts and coding agents | [npm](https://www.npmjs.com/package/@miragon/pulse-cli) · Homebrew `miragon/tap/pulse-cli` · [executables for Linux, macOS and Windows](https://miragon.github.io/pulse/cli/installation) | Pre-1.0 |
| [VS Code](apps/vscode/README.md)        | VS Code 1.101+, and editors on Open VSX  | [Marketplace](https://marketplace.visualstudio.com/items?itemName=miragon-gmbh.pulse-cockpit) · [Open VSX](https://open-vsx.org/extension/miragon-gmbh/pulse-cockpit)                     | Early   |

The VS Code extension and [Pulse for Orca](apps/orca/README.md) also read Camunda 8 clusters from
8.9 on and retry an incident or change a variable where a profile allows it
([Camunda 8](https://miragon.github.io/pulse/vscode/camunda8)); the MCP server reads them in the
chat and in its web app, and with OAuth on the server the chat takes those two writes and an
admin's cancel of a root instance
([on the server](https://miragon.github.io/pulse/mcp/camunda8)), and the CLI pings them, reads
their status, inspects an instance and waits for it
([in the terminal](https://miragon.github.io/pulse/cli/engines#camunda-8)). The server's image also
holds a [web app](apps/web/README.md): the cockpit and the boards as pages under `/app`, read-only,
for people who sign in through the server's identity provider instead of a chat.

## Get started

Try Pulse in your AI chat on the hosted playground, a seeded CIB seven engine that is read-only
and needs no login. In Claude Code:

```sh
claude mcp add --transport http pulse https://pulse-playground.miragon.ai/mcp
```

Then ask _"Which processes have open incidents right now?"_. Other assistants and your own engine:
[Get started](https://miragon.github.io/pulse/mcp/getting-started). In the terminal, start with
[the CLI](apps/cli/README.md#get-started); in VS Code, with [the extension](apps/vscode/README.md#get-started).

## With your AI assistant

The Claude Code plugin teaches Claude to use the CLI whenever a task touches an engine:

```text
/plugin marketplace add Miragon/pulse
/plugin install pulse-cli@pulse
```

A second plugin, `pulse-artifact@pulse`, builds [Claude artifacts](docs/mcp/claude-artifacts.md)
from a template: live pages in claude.ai that read your engine through the Pulse MCP server, or
chart a read-only tool of [your own MCP server](docs/kit/connectors.md). A third,
`pulse-boards@pulse`, writes [board files](docs/vscode/boards.md#let-claude-code-write-a-board)
from your BPMN models and profiles and checks them as Pulse does.

## Help and feedback

- **Documentation:** every client, setup step and option is explained at [miragon.github.io/pulse](https://miragon.github.io/pulse/).
- **Bugs and ideas:** found a bug or missing something? [Open an issue](https://github.com/Miragon/pulse/issues).
- **Your own server:** modules for your own systems next to Pulse's start from the [Pulse starter](https://github.com/Miragon/pulse-starter).
- **Your own pages:** pages in the Pulse look on your own data, Claude artifacts first, start from the [UI kit](docs/kit/index.md).
- **Product page:** Pulse is part of [Miragon AI](https://miragon.ai/tools/pulse/).

## Contributing

Pull requests are welcome. How to build, test and release Pulse is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Sponsor

We keep Pulse open source and maintain it between client projects. If it shows you why an instance is stuck, we'd appreciate it if you give it a star on GitHub or [sponsor it](https://github.com/sponsors/Miragon).

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture. It builds on [bpmn-js](https://github.com/bpmn-io/bpmn-js) by [bpmn.io](https://bpmn.io/) and the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk).

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
