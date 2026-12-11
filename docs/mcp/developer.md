# Pulse developer guide

From a fresh clone to a running server in one command, or zero if you start with the hosted playground.

## Try it first (no install)

Point any MCP client at the [playground](https://pulse-playground.miragon.ai/mcp)
(`https://pulse-playground.miragon.ai/mcp`): a seeded engine with live traffic,
read-only. See [Connect your Claude in 30 seconds](getting-started.md#connect-your-claude-in-30-seconds). Everything below is for running your own stack.

## Prerequisites

- Node.js 22.22.2 or later (`engines` in the root `package.json`)
- pnpm 10.32.1 (`packageManager`): `corepack enable`; Node.js 25+ has none: `npm i -g pnpm@10.32.1`
- Docker: the playground, and Gradle in a container when no JDK 21 is installed
- Optional: a JDK 21; Gradle then runs on it, and `./gradlew` by hand in `playground/cibseven-example/` needs one

## Clone and run

```bash
git clone git@github.com:Miragon/pulse.git
cd pulse
pnpm play
```

`pnpm play` installs the dependencies, starts the playground in Docker (CIB seven with demo data
and live traffic; the first start builds the engine jar, a few minutes), builds the server and runs
it on `:8400` against the playground, the engine module alone, next to the official
[MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector) on `127.0.0.1`: open the URL it prints (no browser
opens by itself) to call tools and render the widgets, or connect any MCP host to `http://localhost:8400/mcp`.
It boots read-only; `--admin` adds the write tools, `--deploy` deployments, `--multi-engine` a
second engine, `--web` the [web app](../web/sign-in.md#try-it-locally). Your shell's variables win.
Ctrl-C stops only the server; worktrees share the playground (`pnpm stack:down` stops it for all).
The inspector prints its sign-in token, one from `MCP_INSPECTOR_API_TOKEN` too: keep that output out
of shared logs. `.mcp.json` reaches `${PORT:-8400}` and the inspector binds 6274, 6275 and 6278, so
`PORT=<port> CLIENT_PORT=<port> MCP_SANDBOX_PORT=<port> MCP_APP_ORIGIN_PORT=<port> pnpm play` runs a
second worktree's server and inspector, `PORT=<port> claude` its Claude Code session.

## Common tasks

| Command                                         | What it does                                                                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm play:cli -- <args>`                       | The CLI against the playground engine                                                                                                 |
| `pnpm stack:up` / `stack:down` / `stack:status` | Start (`--multi-engine`, `--auth`), stop (`--wipe` drops the volumes) or show the playground                                          |
| `pnpm dev`                                      | The server and the inspector with your own settings (`cp .env.example .env` first)                                                    |
| `pnpm test:one <file...>`                       | Test files in their packages, the packages under them built first, coverage off (`--watch`)                                           |
| `pnpm check`                                    | The bar for every change: install, build, typecheck, test, lint, format; a log per step in `reports/`                                 |
| `pnpm check:all`                                | `check` plus the host simulation, the web app's suite (`test:web`), the template, the Gradle build, the docs build, the engine suites |
| `pnpm lint:fix` / `pnpm format`                 | ESLint and Prettier fixes                                                                                                             |

The gates one by one: `pnpm build`, `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm format:check`.
While you iterate: `pnpm test:one <file...>`, then the package and what depends on it with
`pnpm exec turbo run typecheck test lint --filter=...<pkg>`, then `pnpm check`. A change to a tool,
an engine read's result, its error text or the requests it sends refreshes the goldens with `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update` (the tools/list goldens per configuration: Camunda 7, Camunda 8, both; per operation, the requests each read sends the medium engines of `apps/mcp-server/test/engine-goldens/medium-world.ts` and clusters of `apps/mcp-server/test/engine-goldens/medium-c8-world.ts` (a new read extends `apps/mcp-server/test/engine-goldens/medium-c8-routes.ts`), in `apps/mcp-server/test/__golden__/request-counts.json` and `apps/mcp-server/test/__golden__/request-counts-c8.json`).
`pnpm dev` and `pnpm play` bind 127.0.0.1; `pnpm start` and Docker listen on all interfaces.
The inspector has no chat, so a hand-off shows only in a real host: tunnel the server
(`cloudflared tunnel --url http://localhost:8400`), set `MCP_URL` to the `https://` origin it prints
and restart (Cloudflare's quick tunnels carry no Server-Sent Events, which the server answers in: should
calls hang, use a named tunnel). Anyone with that URL reaches the server, so keep the read-only default.
To debug, press F5 in VS Code (`.vscode/launch.json`) or run any command in a JavaScript Debug Terminal.

Mutation testing runs nightly, never on a pull request, over the packages `MUTATED_PACKAGES` names (the list and why: the repository's [`CLAUDE.md`](https://github.com/Miragon/pulse/blob/main/CLAUDE.md#verification-what-each-check-actually-covers)); locally `pnpm --fail-if-no-match --filter <package> exec stryker run`.
The dependency audit runs nightly too: `pnpm audit --audit-level high` over the lockfile, dev dependencies included, fails on a high or critical advisory and keeps one issue open until a night finds none.

Editors read only `tsconfig.json`: each widget, host-bundle and test tree has a nested one extending the `tsconfig.<x>.json` that checks it (`pnpm lint:package-scripts`); `.vscode/` pins TypeScript.

## Build your own server

[Build your own server](build-your-own.md) starts one from
[Miragon/pulse-starter](https://github.com/Miragon/pulse-starter), the read-only mirror of
`templates/composed-server/`: change the starter in this repository. CI tests the template against
the workspace's packed packages, also with a prebuilt module that brings its own HTML view, and
builds `templates/claude-artifact` the same way (`scripts/test-template.sh`); each release syncs the starter to the mirror as a
[release](https://github.com/Miragon/pulse-starter/releases) of the same version
(`.github/workflows/sync-template-mirror.yml`).

## Documentation

- These pages are Markdown in `docs/`, next to the code they describe, and build into this VitePress site (`pnpm docs:dev`, `pnpm docs:build`), published to [miragon.github.io/pulse](https://miragon.github.io/pulse/) with each release, so the site shows what a release shipped (a pull request only builds them). A user-visible change updates them in the same PR, and `scripts/docs-refs.test.mjs` holds them to the code and to each page's budget of words ([the repository's rules](https://github.com/Miragon/pulse/blob/main/CLAUDE.md#docs)).
- The product page [miragon.ai/tools/pulse](https://miragon.ai/tools/pulse/) is built from [Miragon/miragon-ai-docs](https://github.com/Miragon/miragon-ai-docs).
- [Reference](reference.md) lists every tool, toolset and the common env vars.
