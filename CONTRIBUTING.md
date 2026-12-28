# Contributing to Pulse

Issues, pull requests and discussions are welcome on [GitHub](https://github.com/Miragon/pulse).
This page covers building, testing and releasing Pulse from this repository; using it is on the
[docs site](https://miragon.github.io/pulse/).

## Set up

A fresh clone needs Node.js 22.22.2 or later, pnpm (`corepack enable`, or `npm i -g pnpm@10.32.1` on
Node.js 25 and later) and Docker; no JDK (Gradle runs in a container without one), no `.env`:

```bash
pnpm play               # installs, starts the playground, builds, MCP server on :8400 + MCP Inspector
pnpm play:cli -- ping   # the CLI against the playground engine
pnpm stack:status       # what runs; pnpm stack:up / stack:down start and stop the playground
pnpm check              # the bar for every change: build, typecheck, test, lint, format
```

More tasks and the manual checks: [developer guide](docs/mcp/developer.md). Each client has its own
page: [CLI development](docs/cli/development.md), the [VS Code extension](apps/vscode/CONTRIBUTING.md) and the
[Orca plugin](apps/orca/CONTRIBUTING.md).

## What's in this repository

| Path                                                                                          | Package                                             | Role                                                                          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`apps/mcp-server/`](apps/mcp-server)                                                         | `ghcr.io/miragon/pulse-server`                      | The MCP server: composes the modules, serves HTTP on `:8400`                  |
| [`apps/mcp-server/skills/pulse-artifact/`](apps/mcp-server/skills/pulse-artifact)             | `pulse-artifact` (a Claude Code plugin)             | The skill that builds a Claude artifact from the template                     |
| [`apps/web/`](apps/web)                                                                       | `@miragon/pulse-web` (private)                      | The web app the MCP server serves under `/app`                                |
| [`apps/cli/`](apps/cli)                                                                       | `@miragon/pulse-cli`                                | The command line interface                                                    |
| [`apps/cli/skills/pulse-cli/`](apps/cli/skills/pulse-cli)                                     | `pulse-cli` (a Claude Code plugin)                  | The skill for the CLI's commands and the engine triage                        |
| [`apps/vscode/`](apps/vscode)                                                                 | `pulse-cockpit` (a .vsix)                           | Pulse for VS Code                                                             |
| [`apps/vscode/skills/pulse-boards/`](apps/vscode/skills/pulse-boards)                         | `pulse-boards` (a Claude Code plugin)               | The skill that writes and checks board files                                  |
| [`apps/orca/`](apps/orca)                                                                     | `pulse-cockpit` (an Orca plugin, not published yet) | Pulse for Orca                                                                |
| [`packages/connectors/engine/engine-connector/`](packages/connectors/engine/engine-connector) | `@miragon/pulse-engine-connector`                   | Tools and widgets for Camunda 7, and for Camunda 8 its reads and three writes |
| [`packages/connectors/engine/engine-core/`](packages/connectors/engine/engine-core)           | `@miragon/pulse-engine-core`                        | Core of the engine family: the contract whose reads every dialect answers     |
| [`packages/connectors/c7/c7-client/`](packages/connectors/c7/c7-client)                       | `@miragon/pulse-c7-client`                          | SDK of the Camunda 7 REST dialect family: typed REST SDK and client           |
| [`packages/connectors/c7/c7-core/`](packages/connectors/c7/c7-core)                           | `@miragon/pulse-c7-core`                            | Core of the Camunda 7 REST dialect family: workflow domain, engine REST rules |
| [`packages/connectors/c7/c7-adapter/`](packages/connectors/c7/c7-adapter)                     | `@miragon/pulse-c7-adapter` (private)               | The C7 adapter of the editor hosts' runtime view                              |
| [`packages/connectors/c8/c8-core/`](packages/connectors/c8/c8-core)                           | `@miragon/pulse-c8-core`                            | Core of the Camunda 8 dialect family: its runtime, REST client and readers    |
| [`packages/connectors/c8/c8-adapter/`](packages/connectors/c8/c8-adapter)                     | `@miragon/pulse-c8-adapter` (private)               | The C8 adapter of the editor hosts' runtime view                              |
| [`packages/core/ui/`](packages/core/ui)                                                       | `@miragon/pulse-ui`                                 | Design kit for Pulse views and your own React UIs                             |
| [`packages/core/widget-shell/`](packages/core/widget-shell)                                   | `@miragon/pulse-widget-shell`                       | View runtime and server boot for composed MCP servers                         |
| [`packages/core/runtime-view/`](packages/core/runtime-view)                                   | `@miragon/pulse-runtime-view` (private)             | The runtime view the VS Code extension and the Orca plugin share              |
| [`packages/core/profile/`](packages/core/profile)                                             | `@miragon/pulse-profile`                            | One profile format for the CLI, the editors and the MCP server                |
| [`packages/core/board/`](packages/core/board)                                                 | `@miragon/pulse-board`                              | One board file format and builder for every surface that shows a board        |
| [`packages/core/migration-plan/`](packages/core/migration-plan)                               | `@miragon/pulse-migration-plan` (private)           | The migration plan file the CLI writes and Pulse for VS Code edits            |
| [`packages/core/screens/`](packages/core/screens)                                             | `@miragon/pulse-screens`                            | The shared screens as data, with the builders of their numbers                |
| [`packages/core/blocks/`](packages/core/blocks)                                               | `@miragon/pulse-blocks`                             | The board tiles and screen pieces every surface renders alike                 |
| [`packages/core/http/`](packages/core/http)                                                   | `@miragon/pulse-http`                               | One engine transport for the CLI, the editors and the MCP server              |
| [`playground/`](playground)                                                                   | —                                                   | Demo engine, Compose stack and the public playground                          |
| [`templates/composed-server/`](templates/composed-server)                                     | `Miragon/pulse-starter`                             | [Starter](docs/mcp/build-your-own.md) for your own server                     |
| [`templates/claude-artifact/`](templates/claude-artifact)                                     | —                                                   | [Template](docs/mcp/claude-artifacts.md) of a Claude artifact on Pulse        |
| [`docs/`](docs)                                                                               | `@miragon/pulse-docs` (private)                     | The docs site                                                                 |

The rules for code changes, the architecture invariants and what each check covers are in
[`AGENTS.md`](AGENTS.md).

## Pull requests and releases

Use [semantic commit messages](https://www.conventionalcommits.org/): they drive the release, which
[release-please](https://github.com/googleapis/release-please) cuts for everything together.
[`AGENTS.md`](AGENTS.md) holds the bar a change keeps green
([Verification](AGENTS.md#verification-what-each-check-actually-covers)), the docs it updates
([Docs](AGENTS.md#docs)) and the release train ([Releases](AGENTS.md#releases)).

## Product images

The banners of the READMEs come from the `product-shots` skill of
[Miragon/corporate-identity](https://github.com/Miragon/corporate-identity), described in
[`.miragon/product-shots.yaml`](.miragon/product-shots.yaml). The CLI card shows the terminal of
the docs site's landing demo (journey `.miragon/shots/landing-terminal.mjs`); the Pulse and VS Code
cards show the extension's webview from its dev page (light and dark), the MCP card the incident
view (`.miragon/shots/card-recipe.mjs`, at twice the card's size so it stays sharp). Render them again
from the repository root after the views or the skill changed:

```bash
node packages/core/runtime-view/dev/webview/serve.mjs --build   # the webview dev page the VS Code card loads
node "<product-shots skill>/scripts/listing.mjs"
```

The skill's scripts take Playwright from `PLAYWRIGHT_CORE`, the workspace's with
`export PLAYWRIGHT_CORE=$(node -p "require.resolve('playwright', { paths: ['apps/vscode'] })")`, and
set the title of a window frame in Geist, so install the Geist font before you frame.

The incident view of the MCP card, `docs/assets/widget-incident.png` and its dark twin (the MCP
server's README shows both), is the journey `.miragon/shots/incident-view.mjs`: the cockpit's
incident route of the built MCP server (`pnpm build`, the `engine:operations` toolset) for
ORD-10131's incident on shop-dev, in the host page of `test:host`
(`apps/mcp-server/test-host/host-sim.html`), on a fresh shop sandbox
(`pnpm --filter pulse-cockpit run sandbox:up`). Render it before the covers, since the MCP card
crops it:

```bash
node "<product-shots skill>/scripts/render.mjs" --journey .miragon/shots/incident-view.mjs \
  --viewport 960x620 --chrome mac --title "Incident · Charge payment" --out docs/assets/widget-incident.png
node "<product-shots skill>/scripts/render.mjs" --journey .miragon/shots/incident-view.mjs \
  --viewport 960x620 --chrome mac --theme dark --title "Incident · Charge payment" \
  --out docs/assets/widget-incident-dark.png
```
