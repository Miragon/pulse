# CLAUDE.md

Guidance for AI agents working in this repository.

This file holds what spans the repository. Before you change a folder, read what the table below
names for it: a nested agent file loads by itself only for files in its own folder. When a gate
fails, its message and source say the fix; a rule without a gate is review knowledge and keeps its
reason. Write a rule once, where it belongs, as one sentence with its gate or its reason; how a gate
works belongs in the gate, and when a decision came in its commit or ADR. This file has a word
budget that only shrinks (`scripts/agent-budget.json`).

## What this repo is

Pulse is a pnpm + Turbo monorepo to operate Camunda 7, CIB seven and Operaton engines and to read
Camunda 8 clusters: an MCP server on the official MCP TypeScript SDK with widgets (MCP Apps), the
web app it serves, a CLI and two editor hosts. `CONTRIBUTING.md` lists every package, its README
says what it holds.

| Folder                                               | What it is                                                                  | Read first                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `apps/mcp-server/`                                   | the MCP server: composes the modules, bundles the widgets                   | its `CONTRIBUTING.md`                                         |
| `apps/web/`                                          | the web app under `/app`                                                    | its `CLAUDE.md`, `packages/core/ui/CLAUDE.md`                 |
| `apps/cli/`                                          | the CLI, `@miragon/pulse-cli`                                               | its `CLAUDE.md`                                               |
| `apps/vscode/`, `apps/orca/`                         | the editor hosts                                                            | `apps/vscode/CLAUDE.md`, for Orca `apps/orca/CLAUDE.md` too   |
| `packages/connectors/engine/engine-connector/`       | the one MCP module: tools, feeds, widgets                                   | its `CLAUDE.md`, for widgets those of ui and widget-shell too |
| `packages/connectors/engine/engine-core/`            | the contract every dialect answers                                          | its README                                                    |
| `packages/connectors/c7/`, `packages/connectors/c8/` | the dialects' clients, cores and adapters                                   | each README, for an adapter `apps/vscode/CLAUDE.md` too       |
| `packages/core/ui/`, `packages/core/blocks/`         | the design kit, the building blocks                                         | `packages/core/ui/CLAUDE.md`                                  |
| `packages/core/widget-shell/`                        | registrar, server boot, view runtime                                        | its `CLAUDE.md`                                               |
| `packages/core/runtime-view/`                        | the view both editor hosts show                                             | `apps/vscode/CLAUDE.md`, `packages/core/ui/CLAUDE.md`         |
| other `packages/core/*`                              | the profile, board, screen and migration plan formats, the engine transport | each README                                                   |
| `playground/`                                        | the demo engines                                                            | its README                                                    |
| `templates/`                                         | the starter for a server of your own, the Claude artifact                   | each `CLAUDE.md`                                              |

### Direction

Pulse is the operations part of a headless engine tooling: AI agents reach the engines through the
MCP server, fixed runs through the CLI.

- **Core first, views last.** A new capability starts in its family's core, then becomes a CLI
  command and a tool, and gets a view only where a person needs one: automation has no view to
  click.
- **No parity duty.** A new feature need not reach both the chat and the editors;
  `docs/vscode/parity.md` says what differs.
- **One server per customer**, run next to that customer's engines: engine credentials never leave
  the customer, so build no tenancy across customers into the server.
- **An unknown outcome is no failure.** A write that may have been applied says so and is never
  reported as failed, or its caller runs it twice.
- **Unattended agents get a server of their own** (`docs/mcp/agents.md`), limited by the engine's own
  rights and, only where wanted, by an agent gateway in front. Build no rule file, rules per client
  or queue into Pulse, and never require a gateway.

### Where code goes

Three axes decide where code goes, and they stay apart:

- **Vendor** (CIB seven, Operaton, Camunda 7): runtime config per engine, `flavor` →
  `EngineProvider` (`packages/connectors/engine/engine-connector/src/providers/`), which holds only
  real differences (cockpit routes, branding, client hook), never a package or an app.
- **Dialect** (an engine API family): one package family under `packages/connectors/<dialect>/`
  whose core implements engine-core's contract, `c7` (the Camunda 7 REST API all three vendors
  serve) and `c8` (Camunda 8), never an MCP server app or a module of its own.
- **Interface** (how a person or an agent reaches an engine): an app under `apps/`. No app and no
  package imports an app (`pnpm lint:architecture`).

A Camunda 8 cluster is read-only but for the retry of an incident, the change of a variable and, on
the server under `admin`, the cancel of a root instance, each only where its profile says
`"readOnly": false`, on the server only with OAuth (`docs/mcp/camunda8.md`).
`scripts/camunda8-scope.test.mjs` and `scripts/camunda8-scope.writes.test.mjs` hold every text that
says so to the code.

Above the dialects stand one MCP server app, one module, `engine`, and one contract core,
`@miragon/pulse-engine-core` (`engine-connector-spans-the-dialects`). A family's packages are named
`<family>-<role>` (`pnpm lint:naming`): `-connector` (the MCP module), `-client` (the wire), `-core`
(the pure domain) and `-adapter` (for the editor hosts). Family code stays in its family;
`packages/core/` holds what every family builds on (`core-is-foundation`). A port, read model or
rule enters engine-core when both dialects answer it with the same meaning
(`scripts/engine-core-admission.test.mjs`; the exceptions are its README's table).

### What the surfaces share

The surfaces (the MCP widgets, the editors' webview, the web app) share a core up to building
blocks, not everything: each keeps its own screens and host wiring, and none is forced to replace a
screen (`apps/vscode/docs/adr/ui-foundation.md`). What more than one shows has one framework-free
builder, so its numbers agree everywhere, and a shared block by default: a primitive in
`@miragon/pulse-ui`, an engine block in `@miragon/pulse-blocks`, props and callbacks only
(`packages/core/blocks/src/no-host-context.test.ts`). Every UI is React on `@miragon/pulse-ui`.

## Commands

```bash
# A fresh clone needs Node, pnpm and Docker only (no JDK, no .env):
pnpm play                            # install, playground, build, MCP server on :8400 + MCP Inspector
                                     # (--web adds the web app on :8400/app, --admin the writes)
pnpm play:cli -- ping                # the built CLI against the playground engine
pnpm stack:up | stack:down | stack:status   # the playground in Docker (--multi-engine, --auth)

pnpm install --frozen-lockfile       # all deps are public
pnpm check                           # the bar for every change, one log per step in reports/check/
pnpm check:all                       # plus test:host, test:web, template, Gradle, docs build, CLI engine suites
pnpm build | typecheck | test | lint | format:check   # its parts; lint:fix and format write
pnpm test:one <file...> [--watch]    # inner loop: deps built, coverage off (a file alone fails the floors)
pnpm generate                        # the c7 SDK and route tables from the one spec

pnpm dev                             # the server with your own .env (.env.example) + MCP Inspector
pnpm docs:dev | docs:build           # the docs site
```

`pnpm play` and `pnpm dev` rebuild on a change to the app; a package's change needs its build.
Widgets render in the Inspector's Apps tab. More (options, ports, a tunnel to a real chat host):
`docs/mcp/developer.md`.

## Docs

Docs are held to the code: `scripts/docs-refs.test.mjs` (tool names, repo paths, identifiers, word
budgets), `scripts/old-names.test.mjs` (retired names), `scripts/docs-sidebar.test.mjs` (every page
in the sidebar) and `pnpm lint:package-scripts` (pnpm filters). `docs/` is the docs site (VitePress,
skill `miragon-brand:docs-site`). A pull request builds it; only a release or a dispatch on `main`
publishes it (`pnpm lint:github`).

A user-visible change (env vars, tools, ports, getting-started steps) updates the docs in the same
PR. Below 1.0 there is no upgrade page and no migration note: a breaking change says so in its
commit (`!` plus a `BREAKING CHANGE:` footer). A change the product page
https://miragon.ai/tools/pulse/ shows needs a PR in Miragon/miragon-ai-docs too.

## Design system (binding)

All UI work follows the Miragon design system, whose source of truth is the skill
`miragon-brand:modeler-tool-design`. Before any UI work, on the widgets, the web app and the webview
too, read `packages/core/ui/CLAUDE.md`: it holds the deviations from the guide the owner decided.
Every word in the UI follows `miragon-brand:brand-tone`; widgets and web app speak German and
English by the host's locale, the editors English only. Colours come only through the theme's roles,
never as palette classes or raw colours (`scanColors`), and nothing sets a `--cd-*` outside the
vendored copies (`packages/core/ui/src/theme/token-drift.test.ts`).

## Architecture invariants

They hold for the MCP server, its modules and its widgets; the package rules of invariant 8 for
every workspace package.

1. **New operations tools go through the registrar (`createToolRegistrar`), never a raw
   `server.registerTool()`** (ESLint). How to add a tool, a feed or a route:
   `packages/connectors/engine/engine-connector/CLAUDE.md`.
   - A destructive or admin tool goes into `ADMIN_ONLY_TOOLS`; the read-only floor holds only
     `readOnlyHint` tools (`toolsets.test.ts`). Every write states `destructiveHint`, truthfully: a
     destructive write that says `false` passes every gate and lands in `operations` without a plan.
     Fix the annotations, not the test.
   - A destructive or bulk write answers first with its plan, sends nothing, and writes only with
     that plan's `planToken` (`needsPlan`); one whose arguments can widen its reach states
     `plan.when`.
   - Toolsets fail closed: without a suffix the read-only floor, under OAuth `operations`; `admin`
     only by name; an empty or unknown suffix is the floor. Without OAuth a wider toolset fails the
     boot unless `MCP_ALLOW_UNAUTHENTICATED_WRITES=true`.
   - `engine_create_deployment` registers only with `ENGINE_ALLOW_DEPLOYMENTS=true`: deploying
     BPMN/DMN is code execution in the engine JVM. Never relax that gate or fold it into a toolset.

2. **Never talk to an engine directly.** All engine access goes through
   `resolveEngine`/`withEngine`, a read of either dialect through `resolveRuntimeEngine`. A client
   you construct or cache yourself bypasses that routing and the engine's credential.
   - No call is ever rerouted: an engine it cannot serve (a refused profile, another dialect, a
     read-only one under a write) refuses it before anything is sent.
   - There is no per-user or in-memory engine selection: the server is stateless, one `McpServer`
     per request, and runs on several replicas.

3. **A bundle view is registered in its module's view map, `apps/mcp-server/src/ui/view-registry.ts`
   and the tool-name constants**; one that misses a link is silently absent
   (`apps/mcp-server/test/view-registry.test.ts`).
   - New engine UI of the chat is a cockpit route, never a second view
     (`apps/mcp-server/test/widget-contract.e2e.test.ts`). A screen of the web app's own is no view
     (`apps/web/CLAUDE.md`).
   - No package under `packages/connectors/` registers a resource of its own (ESLint).

4. **The view bundle's `resolve.dedupe` spreads widget-shell's `VIEW_BUNDLE_DEDUPE` whole: never
   remove or trim it**, not in the server, the web app or the templates (no gate holds the
   templates). Without it the React contexts split and every in-widget query hangs on "Loading…"
   (`apps/mcp-server/test/view-bundle.test.ts`, `test:host`).

5. **There are three render paths; pick deliberately:**
   - Registrar tools (`src/tools/`): plain JSON data _for the model_.
   - Widget tools (`engine_open_cockpit`, a customer module's `*_show_*`): a view, through
     `showToolBinding` and `buildViewResult`.
   - `*_data` feeds (`...appOnly`): app-only JSON for a view's refresh and navigation, never bound
     to a view, or the host renders the result instead of returning it.

   Tool input is strict (`strictToolInput`): an unknown key is an error, never a silently dropped
   filter (the boot refuses anything else). A concept has one parameter name on every tool, and one
   that means the same everywhere is explained once, in the module instructions.

6. **MCP App widgets compose from `@miragon/pulse-ui` and the view runtime of
   `@miragon/pulse-widget-shell/widgets`; never re-inline their primitives**, or look, states and
   words drift apart between the surfaces. Before changing a view in any package read
   `packages/core/ui/CLAUDE.md` (kit, tones, numbers, BPMN, words) and
   `packages/core/widget-shell/CLAUDE.md` (host, states, lists, reads).
   - A field, count or action added to a cockpit view or a board that the editors' webview shows too
     updates `docs/vscode/parity.md` in the same PR; no gate sees a missing row.
   - Widgets reach the host only through widget-shell's view host and query hooks, never ext-apps'
     runtime (ESLint `no-restricted-imports`). Every tool that opens a view is a read, since a host
     that drops `structuredContent` makes the view run it again
     (`apps/mcp-server/test/view-registry.test.ts`).
   - A page outside a chat writes nothing: for the web app
     `packages/core/widget-shell/src/web/forward.ts` admits reads alone, for a Claude artifact the
     recorder and its `pnpm dev` refuse a tool without `readOnlyHint` (`pageToolRefusals`), the
     published page's caller does not.
   - Every package that shows UI runs pulse-ui's brand gates in its own `brand-gates.test.ts` (the
     editors' webview in `apps/vscode/test/architecture/`); no gate sees a package without one.
   - One term per thing across the product, the extension included: `PRODUCT_GLOSSARY` (each
     catalog's word test; the extension's `product-words.test.ts` also refuses a text that promises
     a later feature).
   - **Counts mean the same on every surface.** Count words come from `COUNT_TERMS`
     (`docs/glossary.md`). "Incidents" are open root incidents: a call activity's copy counts in the
     called process only (`scripts/root-incident-rule.test.mjs`). "With incident" is read from the
     runtime, never from the history, which finds nothing below history level FULL. A feature more
     than one surface shows takes its numbers from one builder over one read, held by numbers tests
     (`*.numbers.test.ts`) over each dialect's recorded answers.
   - **What a widget tells the model** is built by `askAiPrompt`/`modelContextText`: a hand-off is
     posted as the USER's message, so engine text goes in only as `untrusted`. It names no tool
     (`scripts/hand-off-refs.test.mjs`).

7. **Shared server data paths are single-sourced.**
   - **Honest numbers**
     (`packages/connectors/engine/engine-connector/src/data/honest-numbers.test.ts`): primary rows
     and counts propagate errors; enrichment degrades to `null` (rendered "—"), never 0. Totals come
     from `/count` or statistics, never a capped page or scan (the named exceptions: the READMEs of
     c7-core and screens), and a count that stops early says so as a lower bound (`atLeast`, shown
     as `≥ n`).
   - **Expensive reads have floors**: what loads the engine's database is kept 30 s per caller, a
     Camunda 8 cluster's screen reads and counts for every caller, never an answer that misses a
     part; which of them a write drops, the engine module's `CLAUDE.md` says.
   - **One home per engine REST rule**, for the server, the CLI and the adapters alike: Camunda 7's
     rules in `@miragon/pulse-c7-core`, Camunda 8's in `@miragon/pulse-c8-core`, what both share in
     `@miragon/pulse-engine-core`, never a copy in a surface. The workflow rules (selection, an
     incident's cause, the live verdict) live there too, so `pulse status` and `engine_status`
     answer alike. A 404 is "none" only by `isMissing`; any other fails loud, or a wrong REST root
     reads as an empty engine.
   - **One transport**: every engine request goes through `@miragon/pulse-http`, which holds the
     wire's rules (redirects, deadline, retry, masking; its README), never a `fetch` of your own;
     each surface runs its `TRANSPORT_CASES`.
   - **One Camunda 7 REST spec** (`packages/connectors/c7/c7-core/spec/api.json`, never edited,
     corrected by its `patches.json`): `pnpm generate` writes the SDK and the route table. Whether a
     request only reads is `intentOf(routeOf(…))`, never its method: a read-only engine refuses
     writes by it.
   - **Caller identity** comes from the server's own OAuth only
     (`packages/core/widget-shell/src/caller.ts`), never from anything a client chooses; a
     per-caller cache keys on `callerCacheKey` (caller and bearer token), or one caller reads
     another's answer.

8. **Modules are self-contained peers; an MCP server app is a thin composition root.**
   - **Layout and naming** are load-bearing (`pnpm lint:naming`):
     `packages/connectors/<family>/<family>-<role>`, `packages/core/<name>`, `apps/<dir>`, npm
     `@miragon/pulse-<dir>` (`apps/vscode` alone is `pulse-cockpit`); a package outside them falls
     out of every other gate.
   - **Dependency edges** are rules of `.dependency-cruiser.cjs` (`pnpm lint:architecture`), whose
     messages say what each allows: connectors never import each other, a client imports no Pulse
     package and a family core engine-core alone.
   - **The module port.** A module exports its definition in `src/module.ts` (`ComposableModule`)
     and registers on the official SDK's own API; Pulse adds no facade over the SDK, so the SDK's
     docs apply as they are.
   - **Auth.** The server is authenticated exactly when its boot installed an OAuth provider, never
     inferred from an env var
     (`packages/core/widget-shell/src/composed-server.module-boot.test.ts`).
   - **The app composes, nothing more:** `setup.ts` lists the modules and what they share; widgets
     and boot plumbing live in packages.
   - **Writes.** A write registers only through the registrar, whose toolset filter
     (`withToolsetFilter`) decides it, never an ad-hoc `toolset === …` compare, which fails open; a
     profile's `readOnly` holds there and in the transport, and every write leaves the registrar's
     audit line, which never holds a value of the data written. In a widget every write runs through
     `useEngineAction`, which checks the host's `writes` and confirms with its target named.

## Contracts

- **Never aggregate a RATE across engines.** Engines host different processes, so a rate or duration
  summed over engines measures their process mix; sum absolute counts, and compare like for like by
  one process.
- **Pinning.** `dependencies` and `devDependencies` stay exact; what a consumer shares (React, zod,
  bpmn-js, the MCP SDK, the Pulse libraries as `workspace:^`) is a ranged peer plus an exact
  devDependency, so a host resolves one copy. A published package imports only what it declares
  (`scripts/published-imports.test.mjs`) and ships no test and no TypeScript source to a type
  checker (`scripts/pack-contents.mjs`). A bump of a shared library reaches the templates in the
  same PR (`scripts/template-pins.mjs`).
- **Never hand-write a widget's `_meta`:** `showToolBinding`, `appOnly` and `forViews` stamp both
  halves. `apps/mcp-server/test/widget-contract.e2e.test.ts` finds the tools by name (`*_show_*`,
  `*_open_*`, `*_data`), so the naming is load-bearing.
- **What the model reads, what an engine read gives and how it fails are goldens**
  (`apps/mcp-server/test/tools-list.golden.test.ts`, `scripts/error-path-goldens.test.mjs`); they
  change only through their package's `golden:update`, never by hand. A change of the model's tools
  keeps the operator tasks' score (`apps/mcp-server/test/operator-tasks/score.json`,
  `pnpm lint:ratchets`).
- **The kit surface is a golden:** a name of pulse-ui or widget-shell a customer's page builds on
  leaves only after a release that marked it `@deprecated` (`scripts/kit-surface.mjs`,
  `pnpm lint:ratchets`).
- **The model's text and the bundles with a `test/__golden__/bundle-budget.json` have shrink-only
  budgets** (`char-budgets.json`, `pnpm lint:ratchets`); growth needs a `Ratchet-Exception:` trailer
  that says why.
- **Federation happens in an external MCP gateway in front of this server**, never by an upstream or
  proxy mechanic here (dropped deliberately in #162).
- **An artifact ships the licences of the works it bundles** (`THIRD_PARTY_LICENSES.txt`, held by
  each artifact's drift test): a bump of a bundled package runs `pnpm third-party-licenses` after
  `pnpm build` in the same PR.
- **The server reads no `PULSE_*` variable** (PulseAudio's and the CLI's): a server setting is
  `ENGINE_*`, `ENGINES_*` or `MCP_*` (`scripts/server-env-names.test.mjs`).

## Releases

The release workflows hold the publish credentials and no pull request runs them: `pnpm lint:github`
holds that for the other channels, review for `release-please.yml` and the npm and VS Code publish.
It also pins their security shape and every action to a commit SHA with its version as a comment.

- **One release-please train.** Conventional commits on `main` drive `release-please.yml`: one
  Release PR bumps every version in lockstep, merging it creates the release, and every publish job
  waits for approval of the `release` environment (`pnpm lint:github`).
- **npm:** the libraries and the CLI publish by OIDC trusted publishing, everything else stays
  `private`. A package new to npm is published once by hand and gets its trusted publisher before
  the release that first publishes it (`docs/cli/releasing.md`). Retired names (the `@miragon-ai/`
  packages, engine-client) are never reused.
- **The starter** reaches customers through the read-only mirror `Miragon/pulse-starter`: change
  `templates/composed-server` here, never the mirror.
- **The other channels** (the .vsix, the Orca plugin, the server image, the CLI's executables, image
  and formula) are described in `apps/vscode/CONTRIBUTING.md`, `apps/orca/CONTRIBUTING.md`,
  `docs/mcp/operations.md` and `docs/cli/releasing.md`. A job that holds a credential runs no
  package manager and no JVM build (`pnpm lint:github`); the VS Code publish alone runs one
  `pnpm install --ignore-scripts`.

## Verification: what each check actually covers

- **`pnpm typecheck`**: the only check that type-checks all widget, app view and test code;
  `pnpm build` bundles an app's view code unchecked.
- **`pnpm test`**: Vitest with the wire goldens, the architecture tests and the coverage floors,
  then the repo guards in `scripts/*.test.mjs`. It **renders** in happy-dom (the chat's cockpit,
  pulse-ui, the blocks, widget-shell, the web app) and in Chromium (the runtime view's webview,
  pulse-ui's and widget-shell's pages without a build), not the built widget bundle in a host
  (`test:host`) or the built web app on the server (`test:web`);
  `scripts/verification-claims.test.mjs` holds this line.
- **`pnpm lint`**: ESLint, dependency-cruiser, knip and the `lint:*` gates of the root
  `package.json`.
- **`test:host`** (`pnpm --filter @miragon/pulse-mcp-server test:host`): the **built** widget bundle
  in a host; run it for changes to widgets, widget-shell, pulse-ui or the ext-apps pin.
- **`test:web`** (`pnpm --filter @miragon/pulse-mcp-server test:web`): the **built** web app on the
  real server under OAuth; run it for changes to the web app, widget-shell's `src/web` or the page
  root.
- **Template** (`scripts/test-template.sh`): builds and tests both templates against the packed
  libraries. ESLint, knip and dependency-cruiser skip `templates/`, so review holds their code
  rules.
- **Engines**: CI runs `test:engines` on CIB seven, Operaton and Camunda 8 and Pulse for VS Code's
  e2e; `pnpm check` runs none of them.
- **CI scopes** (`scripts/ci-scopes.mjs`): a new job gets `needs: changes` and a scope; a test that
  reads a file outside its package adds it to `PATH_RULES` or `ALSO_READ_BY` and to the `inputs` of
  its package's `turbo.json` (no gate), or a change of that file alone skips the test in CI and
  replays its cached result here.

A green `pnpm check` (build, typecheck, test, lint and format) is the minimum bar for every change;
widget changes also need `test:host` and a manual render check in the MCP Inspector (`pnpm play`,
with `--admin` for writes).

**Ratchets only move one way** (`pnpm lint:ratchets`, its header lists them): floors and thresholds
rise, budgets, suppressions and expected failures shrink. The one escape is a
`Ratchet-Exception: <reason>` trailer on every commit that makes the violation; never weaken the
checker instead. Split code that breaks a lint budget (`STRICT_PACKAGES` of `eslint.config.mjs`),
never suppress it.

**Nightly, never on a pull request:** mutation testing over the packages `MUTATED_PACKAGES` names
(`scripts/check-package-scripts.mjs`), which a package joins only by an owner decision, and the
dependency audit (`.github/workflows/audit-nightly.yml`).
