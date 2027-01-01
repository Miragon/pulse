# Engines

The CLI works with Operaton, CIB seven and Camunda 7, which speak the Camunda 7 REST API, and
reaches a [Camunda 8](#camunda-8) cluster with `pulse ping`, `pulse status`, `pulse inspect` and
`pulse wait`. Each has its own adapter in the CLI, so a difference of one engine stays in one place.

## Compatibility

| Engine    | `flavor`   | Tested in CI with                                      |
| --------- | ---------- | ------------------------------------------------------ |
| Operaton  | `operaton` | `operaton/operaton:2.1.5`                              |
| CIB seven | `cibseven` | `cibseven/cibseven:run-3.0.0`                          |
| Camunda 7 | `camunda7` | 7.24.0 until its image left Docker Hub (November 2026) |
| Camunda 8 | `camunda8` | `camunda/camunda:8.9.28` and `8.10.9` on H2            |

CIB seven 3.0 serves only its web app under `/webapp` (2.2 also served the classic one under
`/camunda/app`): a profile's `cockpitUrl` for a 3.0 engine names `http://<host>/webapp/`. An
incident of a JavaScript script reads `Error: …` where 2.2 wrote `PolyglotException: …`, so a
`pulse status` group or an alert on that text changes with the update.

Commands for features an engine does not offer fail with the engine's error. Property names that
differ between the engines are both accepted (`operatonFormRef`, `camundaFormRef`).

## Camunda 8

A cluster from 8.9 on speaks the Orchestration Cluster REST API, which the CLI reads without a
catalog of its own (the [decision](adr/002-camunda-8-is-a-separate-api.md)). `pulse ping` reads
its topology and prints its version; `pulse status` and `pulse inspect` answer as the MCP server's
`engine_status` and `engine_inspect_process_instance`, and `pulse wait` waits for an end, an
incident or an activity ([Workflow commands](workflow-commands.md)); `commands`, `describe`,
`guide`, `config`, `completion` and `auth` run too, and every other command fails with
`DIALECT_NOT_SERVED` before it sends anything.

```sh
pulse config set cluster --url http://localhost:8080/v2 --flavor camunda8
pulse ping --profile cluster
pulse status --profile cluster
pulse inspect --business-key B-1 --profile cluster
pulse wait --business-key B-1 --until ended --profile cluster
```

The URL is the REST root, `http://localhost:8080/v2` by default. A cluster names no process
engine, so an `engine` other than `default` is an error there. It signs in with none, Basic auth,
a person's login, a bearer token or client credentials
([Authentication](authentication.md#camunda-8)).

## Choosing the engine

Set `flavor` in a profile, `PULSE_CLI_FLAVOR` or `--flavor`. Without it the CLI uses
`camunda7`, which works for all three engines of the Camunda 7 REST API.

```sh
pulse config set local --url http://localhost:8080/engine-rest --flavor operaton
pulse ping --flavor cibseven
```

`flavor` is the product. `engine` is the name of a process engine on that server
(`/engine/{name}`). See [Configuration](configuration.md#engines).

## Known differences

None that the CLI has to handle today, so every adapter reads the same generated catalog,
`apps/cli/src/generated/catalog.json`.

## Adding a difference

1. If the API description differs, give that engine a catalog of its own: an RFC 6902 patch with a
   `test` guard and a `reason`, applied after `packages/connectors/c7/c7-core/spec/patches.json` by
   c7-core's generator (`packages/connectors/c7/c7-core/scripts/generate-routes.ts`), which then
   writes that engine's spec and route table, rendered by `apps/cli/scripts/generate-catalog.ts`
   and read by that engine's adapter only.
2. If the behaviour differs, wrap the port in `apps/cli/src/engines/<engine>/adapter.ts`.

## Adding an engine

1. Add its name to `FLAVORS` (`apps/cli/src/config/types.ts`).
2. Write `apps/cli/src/engines/<engine>/adapter.ts` on the API it speaks and add it to
   `apps/cli/src/engines/index.ts`.
3. Add a container to the engine suites (`apps/cli/test/integration/support/engines.ts`).

An engine with another API gets its own folder in `apps/cli/src/api/` first.
