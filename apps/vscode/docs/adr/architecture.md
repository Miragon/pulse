# Architecture

- Status: accepted
- Last reviewed: 2026-12-12, later still (a `camunda8` profile with `oauth` signs a person in too, owner decision of that day: `EditorAuth` makes it an `oauth2` target of the C8 adapter as on Camunda 7, the host kit's sign-in holds no dialect, and `EngineRoot` hands the C8 adapter the sign-in's renewing tokens; Pulse for Orca still signs no one in); 2026-12-12, later the same day (_Add Engine…_ names its project file's only profile in `defaultProfile` before it adds another, so the CLI and the MCP server keep their default); 2026-12-12 (a refused profile's way out keeps it for the client that uses it and keeps its file's default, first asking for https in its OAuth URLs, and `EditorAuth` words it on signing in and Set Credentials too, #929); 2026-12-11 (a person's sign-in to an `oauth` profile, #929: the host kit's `connections/sign-in`, the one place of the runtime view that imports `@miragon/pulse-http`, keeps it for the engine origin it was made for, as a stored login, and `EngineRoot` hands the adapter its renewing tokens); 2026-12-08 (the root hands out the commands of the write ports an adapter answers, none where no port offers a write, #842 S2); 2026-11-29 (adding an engine: the host kit's `EngineSetups`, `SetupForm` and `SetupDraft`, which Pulse for VS Code's _Add Engine…_ asks through quick inputs, and `ProjectFileEdit`, which writes the project file as the CLI does); 2026-11-24, later the same day (the migration plan editor: `MigrationPlanPanel` runs in a custom text editor of the extension, `MigrationPlanEditors`, over the open document, writes each edit through its `PlanSource` as one change of that document and checks the changed plan with the tab's debounced `MigrationChecks`, a read; it still imports no write of the engine); 2026-11-24 (the migration plan preview, `MigrationPlanPanel`, a panel session on a `PlanContext` without `PanelEffects` or commands, reads a plan file with `@miragon/pulse-migration-plan`, the core's main entry only; `plans-start-nothing` keeps it from importing a write or a panel that brings one in, and the test 'starts nothing' sends it every intent through recording commands); 2026-11-20, later the same day (the instance view's rows carry a run's duration in ms and a wait's facts, and the view the head strip the editors show as its code, for the shared blocks the webview renders its instance view with); 2026-11-20 (the engine overview's view carries the engine screen's totals for the shared blocks the webview renders its process list with); 2026-11-17 (the C8 adapter runs c8-core's `C8Runtime`, which answers the contract over its wire and its words and decides each failure's kind); 2026-11-16 (the engine connector's server layers `src/lib/engine`, `src/lib/core-adapter` and `src/data` import engine-core's main entry for the MCP server's boards, `engine-connector-contract-by-its-main-entry`; `runtimeOf` runs c7-core's `C7Runtime` as the connector's runtime, built per call, its failures read by `runtimeErrorOf`); 2026-11-15 (the adapters bring their BPMN dialect, `BpmnDialect` of the ports, and the model reader names no vendor; one body serves both composition roots, the host kit's `EngineRoot` over a record of one adapter per dialect, which wires the C8 adapter too and names the dialect of the local engine, #567 by Thomas Heinrichs; the C8 adapter's architecture test fails while it has no engine test, as the C7 adapter's does; Pulse for Orca reads the CLI's user config too: a host hands `TargetMerge` the read of the host kit's `UserConfigRead.of`, which reads no relative path; Orca watches the file's folder, or the folder above while it is missing, and opens the file only where a workspace holds it; later that day a `camunda8` profile became a target of the C8 adapter in both hosts, signed in with none, Basic or client credentials, and an engine whose adapter brings no commands names its target policy's refusal or that Pulse only reads it, #543 by Thomas Heinrichs); 2026-11-14 (Pulse for VS Code reads the CLI's user config: `UserConfigLocation`, `ProfileSource` and the user config's rules of `TargetMerge` in the host kit; `TargetMerge` of the host kit decides the engines of both hosts from their files, and Pulse for VS Code shows a project file it can't read as one problem with no local default engine, as Pulse for Orca did; the switch of D9 landed: the webview's rendering libraries are `react`, `react-dom` and `lucide-react`); 2026-11-12 (later that day, D9 in [ui-foundation.md](ui-foundation.md): the webview moves from Preact to React on pulse-ui in one switch, no `preact/compat`, its closed world changes with that switch; earlier: the webview may import shared building blocks of pulse-ui's React kit and stylesheet by the package's root and `@miragon/pulse-ui/theme.css`, the ports, core, model reader and host kit stay framework-free, owner decision in [ui-foundation.md](ui-foundation.md); a refused target's read-only note is its refusal; the adapter gives the command of Pulse's CLI that triggers an event through the port `EngineCli`, on the engine its `CliTarget` names: the profile of a target's project file with the target's URL, or the default engine's URL); 2026-11-10 (the C7 adapter joined the c7 family as `@miragon/pulse-c7-adapter`); 2026-11-09 (#585 merged: the layers live in the runtime view and the engine adapter, which Pulse for Orca hosts too, the runtime view's contract is `@miragon/pulse-engine-core` and its own ports moved to `ports`; before that, the host kit's connections read the project file with `@miragon/pulse-profile`, the engine contract left the app for `@miragon/pulse-engine-core`, the engine family's neutral core, and 2026-11-08 Pulse's UI foundation in core and webview)

## Context

Pulse shows what a process engine is running, next to the BPMN models in VS Code.
It must be engine-neutral like the Miragon BPMN modeler: Camunda 7 family engines
(Operaton, CIB seven, Camunda 7) now, Camunda 8 later, without reworking the core.
The product owner asked for extremely good encapsulation: a core with logic and UI,
and adapter modules that only provide data and fulfil contracts.

## Decision

### Layers

Seven layers, as folders of three workspace packages since Pulse for Orca (`apps/orca`) became a
second host of the same runtime view: `ports`, `core`, `webview` and `model` (with the host
kit, the engine-neutral host rules both hosts share) in `packages/core/runtime-view` over the
engine contract of `@miragon/pulse-engine-core`, the C7 adapter in
`packages/connectors/c7/c7-adapter`, the VS Code host in `apps/vscode/src/host`.
The packages build their declarations only; each host bundles their sources with esbuild: the
extension its host as CommonJS for Node 22 and the webview as an IIFE.

| Layer        | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Runtime                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `ports`      | The ports only the editor hosts need, in `packages/core/runtime-view/src/ports`: `EngineAdapter` with the connection, the credentials, `EngineWebUi` and `EngineCli`, the local `ModelSource` and `CodeLocator` ports with the `WorkspaceFiles` seam and their read models. The engine contract they plug into is `@miragon/pulse-engine-core` (`packages/connectors/engine/engine-core`: the `ProcessRuntime` and `ProcessCommands` ports, read models and `RuntimeError`; its `./testing` the kit and an in-memory `FakeEngine`)                                                                                                     | none (no DOM, no Node)                |
| `core`       | Engine-neutral logic: use cases turn read models into view models, panel sessions handle webview intents; `packages/core/runtime-view/src/core/protocol` holds the JSON-only messages and view models                                                                                                                                                                                                                                                                                                                                                                                                                                  | none                                  |
| `webview`    | React UI on pulse-ui (D9 in [ui-foundation.md](ui-foundation.md)) and bpmn-js diagram. Renders protocol view models, sends intents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | browser                               |
| `c7-adapter` | `EngineAdapter`, `ProcessRuntime`, `ProcessCommands`, the Cockpit web UI, the CLI command and the BPMN dialect for the Camunda 7 family ([c7-adapter.md](c7-adapter.md)); `packages/connectors/c7/c7-adapter/src/engine-rest` reads and writes the engine's REST API                                                                                                                                                                                                                                                                                                                                                                   | Node                                  |
| `c8-adapter` | `EngineAdapter`, `ProcessRuntime`, the retry, the variable change and the cancel for Camunda 8, and the Operate web UI ([c8-adapter.md](c8-adapter.md)): its wire on the transport with client credentials or a sign-in's tokens behind the transport port of `@miragon/pulse-c8-core`, whose runtime `C8Runtime` (the REST client of the Orchestration Cluster REST API with checked views, the readers, the kind of each failure) it runs, the words of its failures, its BPMN dialect; both composition roots wire it, and a `camunda8` profile is its target, signed in with none, Basic, client credentials or a person's sign-in | Node                                  |
| `model`      | `ModelSource` and `CodeLocator` for the local workspace: reads `.bpmn` files with bpmn-moddle in the vocabulary of the adapters' BPMN dialects, finds the implementing code ([local-sources.md](local-sources.md)); the only layer with bpmn-moddle                                                                                                                                                                                                                                                                                                                                                                                    | none (files through `WorkspaceFiles`) |
| `host-kit`   | The engine-neutral host rules both hosts share: targets from `.pulse.json` and the CLI's user config, the write and live policies, the write audit, logins and a person's sign-in (`connections/sign-in`, #929), panel titles                                                                                                                                                                                                                                                                                                                                                                                                          | Node                                  |
| `host`       | VS Code host: composition root, connections, tree, panels, commands, status bar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Node + `vscode`                       |

The core in the product owner's sense is everything that is engine-neutral
(`core`, `webview`, `host`); adapters only provide data.

### Allowed dependencies

The list is closed: every import edge not listed is an error
(one closed-world config per package: `packages/core/runtime-view/.dependency-cruiser.cjs`,
`packages/connectors/c7/c7-adapter/.dependency-cruiser.cjs`,
`packages/connectors/c8/c8-adapter/.dependency-cruiser.cjs`,
`apps/vscode/.dependency-cruiser.cjs`, each with `allowedSeverity: error`, run by
`pnpm lint:architecture:runtime-view`, `:c7-adapter`, `:c8-adapter` and `:vscode`).

```mermaid
flowchart TB
  extension --> core
  extension --> ports
  extension --> engineCore["@miragon/pulse-engine-core"]
  extension -- composition root only --> adapterC7[c7-adapter]
  extension -- composition root only --> adapterC8[c8-adapter]
  extension -- composition root only --> modelAdapter[model-adapter]
  ports --> engineCore
  modelAdapter --> ports
  core --> ports
  core --> engineCore
  core --> tones["@miragon/pulse-ui/tones"]
  core --> format["@miragon/pulse-ui/format"]
  webview -- types only --> protocol[core/protocol]
  webview --> tones
  webview --> format
  webview -- shared building blocks --> kit["@miragon/pulse-ui (React kit, theme.css)"]
  adapterC7 --> ports
  adapterC7 --> engineCore
  adapterC7 --> c7core["@miragon/pulse-c7-core"]
  adapterC7 --> http["@miragon/pulse-http"]
  adapterC8 --> ports
  adapterC8 --> engineCore
  adapterC8 --> c8core["@miragon/pulse-c8-core"]
  adapterC8 --> http
  hostKit[host-kit sign-in] -- "./oauth" --> http
  http -. "fetch" .-> rest[[engine REST API]]
```

```text
ports       → @miragon/pulse-engine-core (main entry only)
core        → ports (entry only), @miragon/pulse-engine-core (main entry only),
              @miragon/pulse-ui/tones, @miragon/pulse-ui/format (only from views/labels.ts)
protocol    → (nothing outside protocol)
webview     → protocol (type-only), @miragon/pulse-ui/tones,
              @miragon/pulse-ui/format (only from format/), react, react-dom,
              lucide-react, bpmn-js, diagram-js, modeler-shell, fonts,
              @miragon/pulse-ui (the React kit) and @miragon/pulse-ui/theme.css
              (no ./testing, globals.css or fonts.css, no other subpath)
adapter     → @miragon/pulse-engine-core (main entry only), ports,
              @miragon/pulse-c7-core (main entry and ./runtime only),
              @miragon/pulse-http (main entry and ./oauth, from src/engine-rest/http),
              camunda-bpmn-moddle's descriptor (only from src/c7-bpmn-dialect.ts)
c8-adapter  → @miragon/pulse-engine-core (main entry only), ports,
              @miragon/pulse-c8-core (main entry only),
              @miragon/pulse-http (main entry and ./oauth, from src/wire),
              zeebe-bpmn-moddle's descriptor (only from src/c8-bpmn-dialect.ts)
model       → ports (entry only), @miragon/pulse-engine-core (main entry only),
              bpmn-moddle (nothing else may import it; a vendor's descriptor comes from
              the adapter's BPMN dialect)
host-kit    → core, protocol, ports, @miragon/pulse-engine-core (main entry only), Node built-ins
              @miragon/pulse-profile (main entry only, from host-kit/connections/)
              @miragon/pulse-http (main entry and ./oauth, from host-kit/connections/sign-in/,
              the one place of the runtime view that sends: a person's sign-in, #929)
host        → core, protocol, ports, host-kit, @miragon/pulse-engine-core (main entry only),
              vscode, modeler-shell, Node built-ins
              adapters and the model adapter only from host/composition-root.ts
tests, scripts, dev tooling → anything (the kit and FakeEngine: @miragon/pulse-engine-core/testing)
```

The engine contract is the core of the engine family, the neutral layer above the dialects:
`@miragon/pulse-engine-core` in `packages/connectors/engine/engine-core`, which esbuild bundles
like c7-core. It holds what every dialect answers (the read and write ports, ids,
read models, queries, `RuntimeError`, `FailingRuntime`, `ValueKinds`, `MoveReasons`,
`RootCauses`) and, in `./testing`, the conformance kit, its world and the fake. It is the
runtime view's contract too, its one home (owner decision 2026-11-09 on #585: the runtime view
keeps no contract layer of its own). What only the editor hosts need stays in the runtime view's
`ports`: `EngineAdapter` with the connection, the credentials, `EngineWebUi` (the links into an
engine's web UI differ between the MCP server and the editor hosts) and `EngineCli` (the command of
Pulse's CLI that triggers the event a token waits for, which only the editors' move refusals name),
the local ports and their read models. The package keeps the extension's house rules (the
repository's ESLint config names its paths next to the editor trees') and imports nothing (the
repository's `family-core-is-a-leaf`); in the repository the runtime view's `ports`, `core`,
`model` and `host-kit`, the adapter, the hosts and their tests and dev hosts import it, besides
the `src` of a dialect's core (c7-core takes `RootCauses` and, in its `./runtime` entry, the
ids, the read models and `RuntimeError` from its main entry), the engine connector's server layers
that run the contract (its `src/lib/engine`, `src/lib/core-adapter` and `src/data`, by the main
entry, admitted for the MCP server's boards) and tests anywhere; the CLI does not until it serves
a second dialect (`engine-core-consumers`). The runtime view is foundation code, and this is its
one edge into a family, which the owner accepted (`runtime-view-builds-on-the-engine-contract`).
They import its entries, never a file of the package by path (`engine-core-only-by-its-entries`):
a module reached by path would be a second copy of the contract, whose `RuntimeError` the first
copy's `RuntimeError.is` no longer recognises.
`@miragon/pulse-ui/tones` and `@miragon/pulse-ui/format` are Pulse's UI foundation in the runtime
view: the tone vocabulary and `SITUATION_TONES`, the one tone per situation (an open incident, a
running or suspended instance), and the formatters (times to the millisecond, relative times, the
one duration form, exact and compact counts with their lower bound, short ids), both of which the
MCP widgets read too. They import nothing (the repository's
`ui-foundation-entries-import-nothing`), so esbuild bundles about a kilobyte of them and no React.
The webview draws a tone through the kit's pieces (`StateLabel`, `CountFigure`, `StatusStrip`) and
its diagram badges ([user-interface.md](user-interface.md)),
`TimeLabels` and `CountLabels` (webview) and `Labels` (core) delegate to the formatters and set
their locale (English, a 24-hour clock: `en-u-hc-h23`, once per layer: `Labels` in the core,
`LabelLocale` in the webview), a count in a text goes in through them too (`Labels.count`,
`CountLabels.exact`), and the repository's date and number gates keep `Intl`, `toFixed` and a
locale-less `toLocaleString()` out of core, webview and the board format, which writes its counts in
plain digits. The ports, the core, the model reader and the host kit stay
framework-free: `pulse-ui-only-its-foundation` keeps pulse-ui's React kit, its stylesheets and
`./testing` out of them. The webview renders with React on pulse-ui since its switch (D9 of the
owner decisions of 2026-11-12, [ui-foundation.md](ui-foundation.md)), and imports pulse-ui's React
kit and its stylesheet for its screens and the shared building blocks, components on React that take props and callbacks only:
`webview-pulse-ui-by-its-entries` admits pulse-ui's root and `@miragon/pulse-ui/theme.css` besides
`./tones` and `./format`, never `./testing`, `globals.css`, `fonts.css`, another subpath or a file
of the package by path. Only those label helpers import
the formatters (`core/views/labels.ts` and the webview's `format/` folder, the closed world's one
entry for `@miragon/pulse-ui/format`): the formatters keep their locale in the module, so a module
that called them directly would format in the machine's locale until a helper had loaded.

The host kit's connections read `.pulse.json` with Pulse's profile format, for Pulse for VS Code
and Pulse for Orca alike, `@miragon/pulse-profile` (`packages/core/profile`, its main entry,
bundled by esbuild like c7-core): `TargetsParser` hands it the file's text under the credential policy `none` (a file
others share names neither a secret nor the variable that holds one) and maps each verdict onto a
target or a problem, `refusalsOn` with the extension's `Surface` for what it cannot serve (the
auth types bearer and passthrough, a named process engine, a missing `url`, `headers`), and
`describeProblem` for the wording, behind which `TargetsParser` puts the way out the format leaves
to each reader: after an auth type the format does not take, the auth types a target then connects
with in every host (`none`, `basic` and `clientCredentials` in both dialects, and `none` alone
toward plain http beyond this machine, both said since a refused profile hands the reader no
`url`; `oauth`, whose profile lists its engine, connects once a person signed in where the host
signs in, Pulse for VS Code through the host kit's sign-in, and `TargetPolicy.refusal` keeps it
for the CLI where not); after an auth type or `headers` the extension does not serve, never a
change that breaks the profile for the client that uses it (#929): it keeps the profile for that
client (the CLI, which applies `headers` on both dialects and serves `bearer` and `oauth`; for
`passthrough` the MCP server, from a project file, with a `url`, the default engine and no
`headers`, since it reads no CLI config, else the change itself), first asking for https in an
OAuth URL of it (`issuer`, `authorizationEndpoint`, `tokenEndpoint`) on plain http beyond this
machine, which the CLI and the MCP server refuse too, names it in `defaultProfile` where it is its
project file's only profile without one (`defaultProfileOf`), since the CLI and the MCP server
take that profile as their default until a second one comes, and adds one for this client without
what it refuses, toward plain http beyond this machine with `none` alone, since `TargetPolicy`
refuses every login there, a person's sign-in before its browser opens
(`TargetPolicy.tokensInClearText`); `TargetPolicy.refusal` words its `oauth` refusal alike, its
target carrying `onlyOfItsFile`. The URL rules of the token endpoint, which the format keeps as
written, are the parser's, since the client secret goes there: an http or https URL without
credentials and fragment, trimmed, a query kept. `EditorAuth`
(`packages/core/runtime-view/src/host-kit/connections/editor-auth.ts`) words, once, each way out
that keeps a profile for another client or names the auth types this client takes: on reading, on
connecting, on signing in (a profile with a client secret, which Pulse's public client refuses)
and on Set Credentials (a profile without a login, toward plain http beyond this machine with an
https `url`). `TargetPolicy`'s https refusals are fixes of the profile, not such ways out. The
move refusal's way out through the CLI is the core's: `CliWayOut`
words it, the adapter's `EngineCli` gives the command. The format owns its JSON Schema and the
shared fixtures (the `./testing` entry of the package); the runtime view owns what it makes of each, in
`packages/core/runtime-view/test/host-kit/project-file-fixtures.expected.json`, so rewording a
problem changes no file of the package. The test
`packages/core/runtime-view/test/host-kit/project-file-fixtures.test.ts` holds
`TargetsParser` to them: every profile the format takes is a target with the format's URL, auth
type and read-only flag, or a named problem, and every fixture has exactly one expectation. The
extension reads profile by profile: a credential, a header or a key the format does not know
refuses that profile, never the file, and the other profiles still list engines. One rule of the
host kit, `TargetMerge`, decides the engines of both hosts from the files each read, in order:
within the project files the first name wins, and the local default engine, which the host hands
in, shows only when no file gives a target, every file there could be read and no folder holds
the file only under its former name. Such a file and such a folder are one problem each, and so
is a file a setting names that is missing (Pulse for Orca's), which keeps the local default
engine. A file whose profiles are all refused keeps it too
(`packages/core/runtime-view/test/host-kit/target-merge.test.ts`). The former name is the host
kit's `ProjectFile.FORMER_NAME`, which `TargetsFile` and Pulse for Orca read: such a folder lists
none of its engines, _Configure Engines_ opens that file and writes no second one, and since a
stored sign-in is keyed by the file's path, the rename asks for it once more.

The CLI's user config (`~/.config/pulse-cli/config.json`, found as the CLI finds it, or the file
`PULSE_CLI_CONFIG` names) is the second home of profiles, which both hosts read. The rule
that finds it stays with each reader, since the format reads no file system: the host kit's
`UserConfigLocation` takes the environment, the home folder and the platform from its host, and it
and the CLI's `configFilePath` run one case table, `CLI_CONFIG_LOCATIONS` of
`@miragon/pulse-profile/testing`. A `ProfileSource` names where a file comes from: a project file
read under `none`, the user config under `env-or-literal`, as the CLI reads it; the editors take no
credential and no variable of it, Set Credentials keys a login by profile and file, and a problem
reads `CLI config: …`, its way out never asking to remove what the CLI needs. `TargetMerge` joins
it with the CLI's rules: the project files first, then the user config, whose profile wins a name
as a whole, a refused one too; a non-blank `PULSE_CLI_CONFIG` means that file only, with a warning
while it hides project files, and a relative or missing one is a problem with no engine. A host
hands it the read of `UserConfigRead.of`, which reads the file at its full path and nothing at a
relative one, so no read can name a file it did not read.
`packages/core/runtime-view/test/host-kit/user-config-fixtures.expected.json` holds `TargetsParser`
to every shared fixture read as the user config. Pulse for VS Code reloads when the file changes or
is saved, and when its folder appears or goes (a watcher in the folder above it), so the CLI's first
write, which makes the folder and the file at once, shows without a refresh. Both hosts reload
through the host kit's `EngineReloads`: the triggers of files, settings and a focused workspace
coalesce until they rest for 300 ms, a refresh or a new login loads at once, loads run one at a
time and a load a newer request overtook never applies, so a stale read never replaces newer
engines; a triggered load that fails goes to the host's log (VS Code's Pulse output channel,
Orca's log). Pulse for Orca watches the file's folder, or the folder above it while that is missing,
and moves into the folder when it appears; Orca's `editor.open` reaches files of a workspace only and its panel has no clipboard, so the panel shows the file's path
and Pulse for Orca opens it only where a workspace holds it and never creates it. Pulse for VS Code
writes two files only, both through _Configure Engines_: a missing project file from its template, and a missing user
config with no profiles, created exclusively with mode `0600`.

Each layer has its own `tsconfig.<layer>.json` with `lib`/`types` matching its runtime,
so code that uses `document` in the core or `process` in the webview does not compile.

### Composition root

`apps/vscode/src/host/composition-root.ts` and `apps/orca/src/worker/composition-root.ts` are the
only places that know engines, and each holds two things: the record of one `EngineAdapter` per
dialect (`c7` → `C7Adapter`, `c8` → `C8Adapter`) and the model reader. The record is a
`Record<Dialect, EngineAdapter>` over the dialects of `@miragon/pulse-profile`, so a new dialect
does not compile without its adapter, and the root names the dialect of the local engine
(`local: "c7"`), whose adapter alone brings a local endpoint (`localEndpoint`, required by type
for the named one). Both hand it to the host kit's `EngineRoot`
(`packages/core/runtime-view/src/host-kit/connections/engine-root.ts`, `EngineRoot.of`), the one
body both hosts share, which implements `EngineFactories`: for a configured target it returns the
`ProcessRuntime` and, where the adapter answers write ports that offer a write, their commands
(`EngineCommands`, through `WritePorts.offered`), the `EngineWebUi` (for a
target with a `cockpitUrl`) and the `EngineCli` (for the `CliTarget` the connection builder names:
the target's profile with its endpoint when it comes from a file, the endpoint of the default
engine) of the adapter for `target.engine`, the target's dialect, with the stored login the
target is configured for (Basic, client credentials with the profile's token endpoint, audience
and scopes, or the renewing tokens of a person's sign-in to an `oauth` profile, #929). A target
the target policy refuses (an `oauth` profile no one signed in to, which the host's sign-in cannot
serve, or where the host has no sign-in; a login or a sign-in saved for another endpoint; basic
credentials, a client secret or tokens over plain HTTP) gets a
`FailingRuntime` with the refusal text and no commands; the connection builder keeps the commands
only when the write policy allows them, and where it allows them for a refused target, its
read-only note is that refusal, which names the way out ([writes.md](writes.md)). `EngineRoot`
also gives the local target `TargetMerge` falls back to (`localTarget()`) and the BPMN dialects of
the adapters, which the composition root hands the model reader (`localSources(files)`). The
static `CompositionRoot.create` builds the adapters once per process; nothing else constructs one.
The project file's parser (`TargetsParser`) serves every dialect of the format without naming one
(`EditorAuth.DIALECTS`), so a `camunda8` profile reaches the C8 adapter; that adapter brings no
commands, so `EngineRoot.canWrite` tells the connection builder, before the write policy speaks, to
name the target policy's refusal, if any, or that Pulse only reads the engine.

Adding an engine is a host rule too. `EngineSetups` (`host-kit/connections/setup`) holds the setups
of a Camunda 8 SaaS and a Self-Managed cluster: each step's field with its check and the words that
say where to find the value, and the profile and login the values make; it is the one place of the
host kit that names a dialect, and the engine word gate exempts its folder and no other file of
the host kit. `SetupForm` holds what every setup's steps share (which field shows, its count, its
check, the review with a secret hidden), `SetupDraft` the order of the checks before anything is
written: the file's new text from `ProjectFileEdit`, which writes it as the CLI does (the profile
format's `profileFileText`), never names the profile it adds in `defaultProfile` but names the
file's only profile there where the file holds no `defaultProfile` key (a refused profile or one
without a valid name too, as the CLI's `projectDefault` reads the file), since the CLI and the MCP
server take that profile as their default only while it is the only one, and leaves a file it
can't read whole as it is, the target `TargetsParser` reads from that text, and the target policy's
refusal. Pulse for VS Code's _Add Engine…_ asks the steps through quick inputs (`SetupSteps` over
a `Prompts` port), stores the login with `CredentialStore`, writes the file and the environment
and reads the engine once; Pulse for Orca has no such command.

The rest of the extension is VS Code wiring. `activate` in `extension.ts` hands the
`ExtensionContext` to `PulseExtension`, which builds the connection registry, the
trees, the status bar, the panel manager and the commands (each a class implementing
`Command`, registered by `CommandRegistrar`) and puts them into the context's
subscriptions. No DI container, no plugin registry: adding a dialect means one adapter
package, with its BPMN dialect, and one entry in each composition root's record.

### Host ⇄ webview protocol

Hand-rolled discriminated unions in `packages/core/runtime-view/src/core/protocol` with runtime guards
(`MessageGuards.isWebviewIntent` in the host; the webview, which may import only types,
checks state messages in its `HostBridge`). Rule: **intents in,
state out**. The webview sends intents (`ready`, `refresh`, `selectVersion`,
`filterInstances`, `filterProcesses`, `openInstance`, `openProcess`, `openCall`,
`retryIncident`, `setVariable`, `moveToken`, `setCredentials`, …); the
host answers by pushing the complete `PanelState` with a monotonically increasing
revision; the webview drops stale revisions. Write intents carry no authority: the core
resolves them against the shown snapshot, and the write state travels back in the view
like everything else. The bulk intents neither: `toggleInstances` names ids, but the
core keeps only its loaded rows that an offered action may touch; `selectMatching` and
`startBulk` (which names only the action) carry no ids, and the core collects them
itself ([writes.md](writes.md)). The same holds for jumps: `openCall` names only an element id, the
core finds the called process or instances in its snapshot and opens them through
`PanelEffects` (`openDefinition`, `openLatestDefinition`, `openInstance`, `openMigration`, `pickInstance`);
`openProcess` names only a BPMN process id, and the engine overview opens it only when its
snapshot lists it. A board ([boards.md](boards.md)) is the one panel over several engines: its
intents (`openBoardInstance`, `openBoardProcess`, `openBoardEngine`, `setBoardCredentials`)
name an engine and an id, and the core opens them only when the shown board lists them on that
engine. `filterProcesses` costs no engine call: the overview filters its
snapshot again. `filterInstances` carries up to five variable conditions as text with an
optional type; `VariableConditionRules` decides the type, and the guard drops a filter
whose condition does not fit it. `suggestVariableNames` names nothing either: the core
reads the names of the shown version once and puts them into the view. `openWebUi` carries no URL either: the core picks the shown version or
instance, or the engine's start page in the overview, the extension builds the URL with
the connection's `EngineWebUi` and hands it to `vscode.env.openExternal`. Nothing
awaits a reply, so no correlation is needed. View models carry ISO
timestamps; the webview formats them. Where the webview renders a shared building block of
`@miragon/pulse-blocks`, the view carries the block's data in the JSON form its format names, as
a copy the core's tests hold equal to it: a board's tiles in the board's form, the engine
overview's rows, filter, scope counts and totals in the engine screen's form of
`@miragon/pulse-screens` (`packages/core/runtime-view/test/core/engine-screen-format.test.ts`),
which the blocks word themselves; the overview's view keeps its English summary and empty text
beside them, an additive step of the protocol. Both are deprecated: the webview shows the blocks'
words, which `packages/core/runtime-view/test/webview/engine-wording.test.tsx` holds equal to
them on each state of the core it renders, and the step that brings the engine tab its Incidents
column (open root incidents, D2 as amended on 2026-11-19), which changes that view and its tests
anyway, removes them.
The instance view grew the same way: its rows keep the core's English words (a wait's kind and
detail, a run's duration, an incident's type and cause label, the caller's label) and carry beside
them what the blocks word (a run's duration in ms, a wait's assignee, task type, retries,
message, signal or description, `InstanceView.head`: the head strip the editors show as the
instance screen's code, never one incident alone, which its card shows), which
`packages/core/runtime-view/test/core/instance-screen-format.test.ts` holds to the instance
screen's form; the webview reads the codes back from the core's words where the protocol keeps
only those (a cause label, a wait's kind, closed tables of the core's own labels). A wait's detail,
a run's duration and the headline notice are deprecated beside them: the webview shows the
blocks' words, which `packages/core/runtime-view/test/webview/instance-wording.test.tsx` holds to
the English it showed before on each state of the core it renders; the caller's label stays the
editors' words for the caller's link.

```mermaid
sequenceDiagram
  actor user as User
  participant host as extension
  participant panel as core: InstancePanel
  participant runtime as ProcessRuntime (C7Runtime)
  participant engine as Engine REST
  participant view as Webview

  user->>host: Go to Process Instance… ORD-10144
  host->>panel: open the panel for the instance
  view->>panel: intent "ready"
  panel->>runtime: getInstanceDetail(id)
  runtime->>engine: GET process instance, incidents, variables …
  engine-->>runtime: JSON
  runtime-->>panel: InstanceDetail (read model)
  panel->>panel: build the view model
  panel-->>view: state, revision n
  view->>view: draw diagram, badges, tabs
```

Panel sessions (`EnginePanel`, `DefinitionPanel`, `InstancePanel`, `MigrationPanel`, all implementing
`Panel`) live in the core and are free of VS Code: host actions go through the
`PanelEffects` port, which the extension implements. `MigrationPlanPanel`, the editor of a plan
file, implements `Panel` too, on a `PlanContext` without `PanelEffects` or commands: it writes only
its file, through the `PlanSource` the host hands it (in VS Code the open document of a custom text
editor, so undo, save and the diff stay VS Code's), and its next steps are reads that open another
panel or the file. The browser dev host
(`apps/vscode/dev/host`) runs the same sessions (`?panel=engine`, `definition`, `instance`, `migration`).

The sessions build immutable snapshots and hand them to one `ViewSession`, which owns
the loaded view, the latest-wins ticket and the three published states (loading,
ready/refreshing, failed with the stale view), each carrying the panel's live updates
status. Only the newest load may publish or change state; "load more" is ignored while
a reload is in flight, and a quiet background read (`refreshQuietly`, driven by the
panel's `RefreshLoop`, [live-updates.md](live-updates.md)) skips while either runs and
never publishes `refreshing`. `rebuild` derives a new
view from the loaded snapshot without the engine (the overview's filter), and a session
whose last load failed republishes the failure with the stale view, never a fresh-looking
ready state. The extension keeps one webview, one revision counter and one theme bridge per
panel and rebinds the panel to a fresh session whenever the connections reload (credentials,
endpoint, refresh, settings), disposing the old session's loop; it tells the session whether
its panel is watched, hidden, in a background window or idle. Both hosts open a panel through
the host kit's `HostedPanel`, which holds the order of these steps, the panel's context and
which of its pages hold the live updates; a host brings its surface (whether it is shown, how
closely it is watched, how a state is posted) and its effects. On a reload the session's
`rebound` builds the next one on the new connection with what the person set (a definition's
version, filter, selection and local model, the overview's filter, an instance's selected
element, a migration's target and mappings, a plan's file) and the view it shows, which
`ViewSession.carry` keeps on screen as refreshing until the new connection's read answers, so
the webview keeps its open editors. The next session keeps the live state the person set too,
an open editor's hold and a pause (`PanelLive.adopt`), and `HostedPanel` resumes it with
`resumeKept`, which reads the view again without the page start that ends a hold, then tells it
whether its panel is watched. A panel whose engine a reload removed says so in the panel and
binds again once a reload brings the engine back; an editor that closes or a page that starts
anew in the meantime ends its hold in the kept session.
Panels opened from a `.bpmn` file are keyed by the file URI and compare again with the
file's current content when _Show Runtime Data for This Model_ runs again.

## Consequences

- An undeclared or forbidden import fails the closed world of its package
  (`pnpm lint:architecture:vscode`, `:runtime-view`, `:c7-adapter`; negative tests in each
  package's `test/architecture`); a wrong global fails the package's `typecheck` through the
  `@ts-expect-error` probe of each layer (`packages/core/runtime-view/test/<layer>/runtime.boundary.ts`,
  `apps/vscode/test/host/runtime.boundary.ts`).
- A new engine takes `packages/connectors/<family>/<family>-adapter` with a class implementing
  `EngineAdapter`, an engine test that runs the `ConformanceKit` of
  `@miragon/pulse-engine-core/testing` and one entry in each composition root; core,
  protocol and webview stay untouched. A new engine question is a change to that package: a
  port, a read model, a law and a saboteur there, the use in the core here. ESLint keeps engine words
  out of them; dependency-cruiser fails while an engine test does not run the adapter with the
  kit, and the adapter's architecture test while it has no engine test (`ci-configs.test.ts` of
  the C7 adapter, `engine-config.test.ts` of the C8 adapter). The spike built a Camunda 8
  adapter this way against a mock of the REST API v2 and removed it again to keep the
  prototype small to check.
- Source-only layers keep the build to one esbuild run per host; the extension ships as one
  .vsix, Pulse for Orca as one plugin folder.

## Decision log

Consensus round 2026-10-21 (five reviewers). Repo shape was split 2:2 between one
package with folder rules and workspaces; workspaces won on the tie-break "hard,
machine-checked boundaries beat convention" because per-package tsconfigs close the
globals gap dependency-cruiser cannot see. Superseded on 2026-10-24 by the move into the
Pulse monorepo: its gates know one package per app, so the workspaces folded into one
package, and one tsconfig per layer keeps the globals boundary. `vscode-messenger` was
rejected in favour of plain unions (its host side is bound to the `vscode` API, which
blocks the browser dev host).

Revised on 2026-11-09: one package per app no longer holds for the contract. The product owner
decided on 2026-11-08 that the contract sits above the engine dialects, with Camunda 8 the second
dialect to speak it, so its ports, read models, kit and fake moved to the public workspace package
`@miragon/pulse-engine-core` (`packages/connectors/engine/engine-core`), the core of the engine
family, which the owner made the neutral layer above the dialects on 2026-11-09, with their
floors, their tests and their house rules. The extension stayed one package with six layers; its
contract layer became the barrel of that package plus the ports of the IDE, so no import of the
core, the adapters or the host changed. No `EngineDialect` seam and no C7 runtime moved with it.

Revised on 2026-11-09 again, when #585 (Pulse for Orca) joined: a second editor host runs the
same layers, so they moved out of the app into the private packages
`@miragon/pulse-runtime-view` (`packages/core/runtime-view`: ports, core, protocol, webview, model,
host kit) and `@miragon/pulse-c7-adapter` (`packages/connectors/c7/c7-adapter`, the C7
adapter), each with a closed world of its own; apps never import each other. The product owner
decided that the contract keeps its one home: the runtime view has no contract layer, its layers,
the adapter and the hosts import `@miragon/pulse-engine-core` directly, and the barrel's ports of
the IDE became the runtime view's `ports`. The runtime view importing a family's core is the one
edge of `packages/core` into a family, accepted with that decision. The C7 adapter, first an
exception in the engine family, joined the c7 family it implements by the same decision and keeps
to the rule of every family's adapter (`adapters-own-their-family`).

Revised on 2026-11-12: the product owner replaced the two UI families of 2026-11-08 by a core the
surfaces share up to building blocks ([ui-foundation.md](ui-foundation.md)). The webview's closed
world admits pulse-ui's React kit and its stylesheet for shared building blocks; the ports, the
core, the model reader and the host kit stay framework-free. Later that day the owner replaced
`preact/compat` by one switch of the webview to React on pulse-ui (D9), with which its rendering
libraries became `react`, `react-dom` and `lucide-react` (landed 2026-11-14).
