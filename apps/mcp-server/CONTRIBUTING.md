# Developing the MCP server

The MCP host of [Pulse](../../README.md). It composes the `engine` module into a single server on
the official [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/),
bundles every React widget into one Vite bundle served as per-tool view resources, and serves the
streamable-HTTP MCP transport on port `8400`. The package is `private`: it ships as the image
[`ghcr.io/miragon/pulse-server`](https://github.com/Miragon/pulse/pkgs/container/pulse-server),
built by the root `Dockerfile`. Setup and the repository's bar: [CONTRIBUTING.md](../../CONTRIBUTING.md).

## What it does

- **Composes modules:** loads the modules named in `MCP_ACTIVE_MODULES` (default: all) and
  registers their tools and widgets on one server; a tool name two modules share fails the boot.
  A module with toolsets runs one fail-closed toolset per boot
  ([CLAUDE.md](../../CLAUDE.md#architecture-invariants), invariant 1), and the boot log states it.
  Modules self-describe via their
  `src/module.ts` (`configFromEnv`, `knownEnvVars`, `bootWarnings`, `instructions`, plugin
  factory) against the app-owned port in [`src/setup.ts`](src/setup.ts); the app only lists its
  modules and wires what they share (today nothing), the shared boot selects them and installs
  OAuth.
- **Bundles the widget UI:** Vite builds the two-file bundle `dist/mcp-app.js` + `dist/mcp-app.css`,
  a self-contained bundle (React, Tailwind, all widgets). The boot serves it behind one
  `ui://views/<tool>.html` view resource per widget tool (the `_meta.ui.resourceUri` its
  `showToolBinding` sets),
  each with a prelude naming its view, so `mountViews` picks the tool's view from
  [`src/ui/view-registry.ts`](src/ui/view-registry.ts). The `dedupe` array in
  [`vite.config.ts`](vite.config.ts) is load-bearing (invariant 4 of
  [CLAUDE.md](../../CLAUDE.md#architecture-invariants)).
  The image ships `THIRD_PARTY_LICENSES.txt` in `/usr/share/doc/pulse-server`, the works of others
  the bundle holds with their licence files (the bundle carries none, for its size), read from
  the module graph Vite builds and the stylesheets it inlines:
  `test/third-party-licenses.test.ts` fails while the file misses a work or lists one the bundle
  no longer holds, so a bump of a package the bundle holds writes it again in its pull request
  (`pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server third-party-licenses`). A package
  that ships no licence file gets a copy of its repository's licence under `licences/`.
- **Serves HTTP:** streamable-HTTP MCP on `:8400/mcp` (POST only, stateless: GET, DELETE and HEAD
  get 405), `/health/*` and `/metrics`. No inspector ships with the server: `pnpm dev` starts the
  official MCP Inspector as a process of its own.

The server is self-contained (tools + widget UI in one endpoint); an external MCP gateway in front
aggregates it with other servers ([CLAUDE.md](../../CLAUDE.md#contracts)).

## Run from source

```bash
pnpm dev          # build once, then vite build --watch + tsx watch on :8400 and the MCP Inspector
pnpm build        # build:ui (Vite widget bundle) + build:server (tsc)
pnpm start        # run the compiled server from dist/
```

The published image against the playground (`pnpm stack:up`) joins its Docker network and reaches
the engine by its service name, on Linux and under Docker Desktop alike (`host.docker.internal`
would miss its port on Linux, which the playground publishes on `127.0.0.1` only);
`ENGINE_COCKPIT_URL` stays on `localhost`, since your browser opens those links:

```bash
docker run --rm -p 127.0.0.1:8400:8400 --network pulse_default \
  -e ENGINE_BASE_URL=http://cibseven:8410/engine-rest -e ENGINE_ID=prod-a \
  -e ENGINE_FLAVOR=cibseven -e ENGINE_COCKPIT_URL=http://localhost:8410/webapp \
  ghcr.io/miragon/pulse-server:latest
```

To exercise write paths locally, set `MCP_ACTIVE_MODULES=engine:admin` and, without OAuth,
`MCP_ALLOW_UNAUTHENTICATED_WRITES=true` in `.env` (plus `ENGINE_ALLOW_DEPLOYMENTS=true` for
deployments). The host simulation of the built widget bundle is in
[`test-host/`](test-host/README.md), and so is the web app's suite on this server (`test:web`).

## Operator tasks

[`test/operator-tasks/`](test/operator-tasks/) replays operators' questions as the tool calls a
model would make to answer them, with no model
([#343](https://github.com/Miragon/pulse/issues/343)). In `pnpm test`, each task boots `createApp`
alone against the medium engines of the engine goldens, two Camunda 7 engines (their writes
answered by `apps/mcp-server/test/operator-tasks/camunda7-world.ts`) or a cluster beside one (its
writes answered by `apps/mcp-server/test/engine-goldens/medium-c8-writes.ts`, a task that writes
on a server with OAuth whose profile of the cluster says `"readOnly": false`), and calls its steps
over MCP. A step's tool must be on the real tools/list and its arguments must pass
the tool's input schema; its answer must hold the facts the step names, and an engine that would
ignore a filter fails it.

`apps/mcp-server/test/operator-tasks/score.json` gives each task a line: `"passes"`, or the step
and text of the failure it ends in today, and why. `pnpm lint:ratchets` lets no task leave and no
expected failure join (`scripts/operator-task-score.mjs`), so a change of the tools, a
consolidation or a rename, rewrites the steps and keeps the score. A new task goes into its
dialect's list (`camunda7-reads.ts`, `camunda7-writes.ts`, `camunda8-tasks.ts`,
`camunda8-writes.ts`) with the line
`"passes"`. Each slice of [#841](https://github.com/Miragon/pulse/issues/841) that gives the model
a read on a cluster has its task there already, marked with its `slot` and the facts of its
question: the slice makes it pass, names those facts in its form's fields where they differ and sets
its line to `"passes"`, and the suite fails until it does.

## Layout

`src/index.ts` and the e2e suites boot the same `createApp`, never a test-only copy: a copy stays
green while the real boot breaks.

| Path                     | Contents                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`           | Server entry: `runComposedServer(createApp)` listens (body cap, drain), under `pnpm dev` too; a failed boot prints one line, exit 1       |
| `src/app.ts`             | `createApp(env, deps?)`: the shared boot over the module list; the e2e suites boot it too                                                 |
| `src/setup.ts`           | The module list and what the modules share (`SharedResources`, today empty)                                                               |
| `src/ui/`                | Widget host bundle: `view-registry.ts` (the views) + `main.tsx` (`mountViews`)                                                            |
| `vite.config.ts`         | Single-file widget bundle config (keep `dedupe` spreading `VIEW_BUNDLE_DEDUPE`)                                                           |
| `skills/pulse-artifact/` | The Claude Code plugin `pulse-artifact`, at this package's version: a skill that builds Claude artifacts from `templates/claude-artifact` |
| `Dockerfile`             | Lives at the repo root; multi-stage build that produces the published image                                                               |
