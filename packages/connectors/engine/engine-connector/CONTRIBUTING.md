# Developing @miragon/pulse-engine-connector

The **engine module** for [Pulse](../../../../README.md): Camunda 7 / CIB seven BPM operations as
`engine_*` MCP tools, plus the interactive cockpit widgets (MCP Apps). Built on
[`@miragon/pulse-c7-client`](../../c7/c7-client), the transport every engine request goes out
through, [`@miragon/pulse-http`](../../../core/http), `@miragon/pulse-ui`,
`@miragon/pulse-widget-shell` and [`@miragon/pulse-c7-core`](../../c7/c7-core), the core of
the Camunda 7 REST dialect family c7 and the workflow domain pulse-cli runs too, which this
module runs over its client. It is the one MCP module of every dialect: a dialect family is a
package family of its own (`c7` today), never a module or a server of its own. The server loads it
as `engine` via `engineModule` (`src/module.ts`), which conforms structurally to the app's
`ModuleDefinition` port. Setup and the repository's bar: [CONTRIBUTING.md](../../../../CONTRIBUTING.md).

## Where the parts live

- **Operations tools** (`src/tools/`): one file per domain (`process-instances`, `tasks`,
  `incidents`, `jobs`, `history`, …), registered through `createToolRegistrar`.
- **Read composites** (`src/lib/core-adapter/composites.ts`): `engine_inspect_process_instance` and
  `engine_status` run `@miragon/pulse-c7-core` over the client; on a Camunda 8 cluster
  `engine_status` is c8-core's `ClusterStatus` over the engine contract's reads, which the server
  hands it on its floors and cuts (`src/data/cluster-status.ts`, through
  `src/lib/engine/cluster-judgement.ts`, the module's one door to c8-core's judgement).
- **The view** (`src/widget-tools/cockpit.ts`): `engine_open_cockpit` and the app-only `*_data`
  feeds derive from the feeds (`src/data/feeds.ts`: name, description, input and read; a route's
  own in `src/data/route-feeds.ts`, its read per dialect) and one route descriptor
  (`src/data/routes.ts`: the ids each route needs and takes, its start data and its facts); what
  the tool offers follows the routes' marks (`src/widget-tools/cockpit-offer.ts`).
- **Widgets** (`src/widgets/`): the cockpit app and its routes, and with two engines or more the
  cross-engine overview; `src/widgets/views.tsx` maps the tool to the cockpit.
- **Engine profiles** (`src/engine-profiles.ts`): the profile file of `ENGINES_FILE` or
  `ENGINES_JSON`, or the single engine of `ENGINE_BASE_URL` and its siblings, read through
  `@miragon/pulse-profile`; `readOnly` on a profile holds in `withServedEngines`
  (`src/lib/engine/served-engines.ts`), with each tool's mark, the dialects it serves.
- **Multi-engine routing** (`src/lib/engine/`): `withEngine` / `resolveEngine`.
- **The engine contract** (`src/lib/engine/engine-runtime.ts`): `runtimeOf(engine)` gives the
  `ProcessRuntime` of `@miragon/pulse-engine-core` for the engine a call resolved, one per dialect
  the server serves (c7-core's `C7Runtime` over the engine port), its failures `RuntimeError`s
  (`runtimeErrorOf`, `src/lib/engine/runtime-errors.ts`). Only `src/lib/engine`,
  `src/lib/core-adapter` and `src/data` import engine-core, by its main entry. A Camunda 8 engine's
  runtime is c8-core's `C8Runtime` (`c8RuntimeOf`) over the module's own Camunda 8 wire
  (`src/lib/engine/c8-connection.ts`), built per call and sharing a count only among the reads of
  the tool call it was built in (`currentMcpCall`; kept past it or built outside any, it reads
  anew), so the parts of a call that read through it read each count once; a part a call hands its
  runtime reads through a part of its own (`partOf`), which reads once itself a shared read that
  failed for another part, and where it took a count another part read before it began, what it
  builds names that read's time and its floor ages from it (`sharedSince`); its failures in their
  own words (`src/lib/engine/c8-errors.ts`); only `src/lib/engine` imports c8-core, by its main
  entry.
- **Engine providers** (`src/engine-provider.ts`, `src/providers/`).
- **Toolsets** (`src/lib/mcp/toolsets.ts`): `read-only` / `operations` / `admin`, the module's
  `toolsets` vocabulary.

## Adding a tool or widget

This module has strict house patterns: read the architecture invariants in
[`CLAUDE.md`](../../../../CLAUDE.md) before adding tools, schemas, or widgets. In short: input schemas live
in `src/schemas/` next to the tools, the pure engine rules in
[`@miragon/pulse-c7-core`](../../c7/c7-core), tools register via the registrar (never a raw
`server.registerTool()`), and a view is a cockpit route (its section, its builder and `*_data` feed, its
start view), never a second view tool (invariant 3).

## Layout

| Path                     | Contents                                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/tools/`             | Registrar operations tools, one file per domain (`index.ts` wires them)                                                                                                                                                                                                                                                                               |
| `src/schemas/`           | The tools' Zod input schemas and the one paging definition                                                                                                                                                                                                                                                                                            |
| `src/widget-tools.ts`    | `engine_open_cockpit` and the `*_data` feeds (`src/widget-tools/`)                                                                                                                                                                                                                                                                                    |
| `src/data/`              | One builder per cockpit route, and the board feed's (`board-data.ts`, over the board builder of `@miragon/pulse-board`); `feeds.ts` (the `*_data` feeds), `route-feeds.ts` (the routes' feeds), `routes.ts` (the routes)                                                                                                                              |
| `src/widgets/`           | The cockpit app, its routes and widgets + `views.tsx`                                                                                                                                                                                                                                                                                                 |
| `src/tool-names.ts`      | Tool-name constants for rename-safe in-widget feed calls                                                                                                                                                                                                                                                                                              |
| `src/lib/engine/`        | Engine routing (`with-engine.ts`, `resolve-engine.ts`), each engine's credential and transport (`engine-connection.ts`; Camunda 8's: `c8-connection.ts`), the model's words for a failure (`engine-error.ts`; Camunda 8's: `c8-errors.ts`), the engine contract's runtime (`engine-runtime.ts`, `runtime-errors.ts`), cockpit links, passthrough auth |
| `src/lib/core-adapter/`  | c7-core's port over the client (its routes, `CORE_ROUTES`, and c7-core's 404 rule applied to the client's errors, `noneIfMissing`), the read composites, `workflow-errors.ts`                                                                                                                                                                         |
| `src/lib/bpmn/`          | The definition XML read, BPMN and task-form reading, completing a user task by its form                                                                                                                                                                                                                                                               |
| `src/lib/mcp/`           | The tool surface: `toolsets.ts`, the paging envelope, variable and failure-text bounds                                                                                                                                                                                                                                                                |
| `src/lib/shared/`        | Pure code the widgets run too (environments, `TaskCompletion`, the landscape fold); the one lib widgets use                                                                                                                                                                                                                                           |
| `src/module.ts`          | `engineModule` (config schema, env mapping, boot warnings, instructions, plugin factory)                                                                                                                                                                                                                                                              |
| `src/engine-boards.ts`   | The board files of `ENGINE_BOARDS_DIR`, read at boot with `@miragon/pulse-board`; `src/board-files.ts` holds them as the module's parts hand them on                                                                                                                                                                                                  |
| `src/engine-provider.ts` | The vendor provider port (`EngineProvider`, `CockpitRef`)                                                                                                                                                                                                                                                                                             |
| `src/providers/`         | `cibseven` / `operaton` / `camunda7` providers (cockpit routes, branding)                                                                                                                                                                                                                                                                             |

## Verify

`pnpm typecheck` type-checks the widget `.tsx` (via `tsconfig.widgets.json`) and fails a type the
declarations of `./widgets` cannot name (via `tsconfig.widgets-types.json`). `pnpm build` emits
those declarations, the entry's graph without its tests, into `dist/widgets-types`, which
`./widgets` names as its `types` ahead of the source a bundler compiles, so a consumer's compiler
flags never reach this code; the template test (`scripts/test-template.sh`) holds that with two
stricter flags. Widgets render only manually through the MCP Inspector `pnpm dev` starts; see the [developer guide](../../../../docs/mcp/developer.md).

`pnpm --fail-if-no-match --filter @miragon/pulse-engine-connector test:engines` needs Docker, and
`pnpm test` leaves it out: it starts a real engine (`PULSE_ENGINE_IMAGE`, Operaton 2.1.5 without
one), seeds the conformance world of `@miragon/pulse-engine-core/testing` through
`@miragon/pulse-c7-core/testing` and runs the kit's read laws on this module's runtime,
`runtimeOf` (`src/lib/core-adapter/c7-runtime.engine.test.ts`), the board feed's build over
that world, every tile read with the numbers of the kit's fake world, and the kit's job laws on its
job world, which c7-core's `seedC7JobWorld` seeds after the read laws
(`src/lib/core-adapter/c7-job-world.test-support.ts`). Beside it, two engines of
the same image (history level FULL and NONE) seeded with c7-core's status world give through
`engine_status`, the verdict feed and the health feed the figures c7-core's recorded status
engine expects, at the default thresholds and at the two on the world's edge, and the one at FULL
gives through the process screen's, the instance screen's and the board's feeds the figures of the
status world's recorded screens (`src/lib/core-adapter/status-world.engine.test.ts`). CI runs it on
Operaton and CIB seven when a file it runs changes. `record:status-world` (Docker;
`pnpm record:status-world` from the root runs it with the CLI's half, then checks the C7 adapter's
build of the screens) records that status engine and those screens anew
(`src/lib/core-adapter/status-world.record.test.ts`, which records only with
`RECORD_STATUS_WORLD=1`: `pnpm test` skips it, `test:engines` does not load it).
`record:c8-status` (Docker; `pnpm record:c8-status` from the root runs it with the CLI's half)
records c8-core's recorded status engine anew on a cluster of camunda/camunda:8.10.9 seeded with
the kit's world, which the Camunda 8 suite holds a live cluster's `engine_status` and verdict feed
to, with the answers the cockpit's routes and the surfaces beside them read
(`src/lib/core-adapter/c8-cockpit-reads.test-support.ts`), which their numbers tests in
`src/data/contract/` replay, and those of `pulse status`
(`src/lib/core-adapter/c8-cli-status.test-support.ts`), which the CLI's half replays
(`src/lib/core-adapter/c8-status.record.test.ts`, which records only with `RECORD_C8_STATUS=1`).

On a `camunda/camunda` image the same command runs the Camunda 8 suite instead
(`src/lib/core-adapter/c8-runtime.engine.test.ts`; each suite skips on the other dialect's image,
and both fail on an image of neither): a local cluster in Testcontainers on H2 or Elasticsearch
(`PULSE_C8_STORAGE`), without security, with Basic or with OIDC on Keycloak (`PULSE_C8_SECURITY`;
`src/lib/core-adapter/c8-cluster.test-support.ts` starts it), single or with multi-tenancy
(`PULSE_C8_TENANCY`, `multi` with Basic or OIDC alone), the world seeded by `C8WorldSeed` of
`@miragon/pulse-c8-core/testing`. Its stack (`src/lib/core-adapter/c8-stack.test-support.ts`) is
a trimmed copy of the C8 adapter's, which `src/lib/core-adapter/engines-config.test.ts` holds to
that package's `cluster-settings.json` and `keycloak-realm.json`, so a bump there fails here until
the copy follows. It configures the cluster as an operator does (a `camunda8` profile whose secret
is in an `ENGINE_SECRET_*` variable) and runs the kit's read laws on the runtime the server builds
over its own Camunda 8 wire, the board feed over c8-core's recorded board with the numbers of the
kit's fake world, the cockpit's overview, incidents, process, instance list, an instance and its
history over that world (`src/lib/core-adapter/c8-routes.test-support.ts`), its causes and an
incident at its instance (`src/lib/core-adapter/c8-causes.test-support.ts`) and its jobs, the
model's job list beside them (`src/lib/core-adapter/c8-jobs.test-support.ts`); the model's
inspection of DSP-3001 and the instance it called as the instance screen holds them, DSP-3001 by
its business key as by its key, the ended ORD-1003 by its business key and the latest dispatch by
its process (`src/lib/core-adapter/c8-inspect.test-support.ts`); the model's ticket draft of
ORD-1002's incident, a Camunda 7 incident's id and an unknown key refused
(`src/lib/core-adapter/c8-incident-issue.test-support.ts`); the model's incident list by each type
the cluster's version names, 8.10's on 8.9 and one no version names refused
(`src/lib/core-adapter/c8-incident-types.test-support.ts`); a Camunda 7 tool refuses the cluster
with nothing sent; the model's read of ORD-1002's and the ended ORD-1003's own variables, and a
string and an object past the cluster's preview, listed cut and read whole by their names, on an
instance of c8-core's `pulse-waits` it starts after the world's reads and the ticket draft, before
the job laws (`src/lib/core-adapter/c8-variables.test-support.ts`); the kit's job laws on its job
world, seeded by c8-core's `C8JobSeed` (`src/lib/core-adapter/c8-job-world.test-support.ts`);
with multi-tenancy the kit's tenant laws too, last, on the tenant world with its instances.
Both suites compare boards by `BoardFigures` of `@miragon/pulse-board/testing`, the rule the C7
and C8 adapters' suites compare by too. CI runs it in `Engines (Camunda 8)`
(`.github/workflows/engines-camunda8.yml`): H2 with Basic for a pull request that concerns Camunda 8
(the camunda8 scope of `scripts/ci-scopes.mjs`), then its tenant laws with Basic and
multi-tenancy, Elasticsearch without security and OIDC nightly, the tenant laws with OIDC too;
locally one leg runs at a time:

```bash
pnpm exec turbo run build --filter=@miragon/pulse-engine-connector...   # once
PULSE_ENGINE_IMAGE=camunda/camunda:8.10.9 PULSE_C8_STORAGE=h2 PULSE_C8_SECURITY=oidc \
  pnpm --fail-if-no-match --filter @miragon/pulse-engine-connector test:engines
```
