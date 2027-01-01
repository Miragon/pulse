# Architecture

The CLI speaks to an engine through a port. Each engine has its own adapter behind that port.
Today every adapter of the Camunda 7 REST API passes straight through to it, and the Camunda 8
adapter reads a cluster through c8-core. When an engine diverges, only its adapter changes.

```mermaid
flowchart TB
  workflow["src/workflow<br/>advance, inspect, retry …"]
  core["@miragon/pulse-c7-core<br/>the c7 family's core: workflow domain, engine REST rules<br/>and engine-core's root-cause rule, bundled"]
  operation["src/operation<br/>dates, --var typing"]
  cli["src/cli<br/>commands, help, describe"]
  port["src/engine-port<br/>EnginePort, EngineAdapter"]
  subgraph engines["src/engines"]
    operaton["operaton/adapter.ts"]
    cibseven["cibseven/adapter.ts"]
    camunda7["camunda7/adapter.ts"]
    camunda8["camunda8/adapter.ts"]
  end
  api["src/api/camunda7-rest<br/>catalog + engine port"]
  rest["Operaton · CIB seven · Camunda 7<br/>/engine-rest"]
  c8api["src/api/camunda8-rest<br/>c8-core's transport port"]
  cluster["Camunda 8 cluster<br/>/v2"]
  workflow -- knows only --> port
  workflow -- renders --> core
  operation -- reads dates, types values --> core
  cli -- selected adapter --> engines
  engines -. implements .-> port
  engines -- uses --> api
  api -- HTTP --> rest
  camunda8 -- C8Runtime over --> c8api
  c8api -- HTTP --> cluster
```

## Layers

| Folder            | What it holds                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/engine-port` | What the CLI needs from an engine: `EnginePort`, `ClusterPort` and `EngineAdapter`. Types only                                                                     |
| `src/engines`     | One adapter per engine: `operaton`, `cibseven`, `camunda7`, `camunda8`                                                                                             |
| `src/api`         | One folder per engine API. `camunda7-rest` builds catalog and port, `camunda8-rest` c8-core's transport port                                                       |
| `src/workflow`    | The workflow commands. They know the port, never an adapter or an API                                                                                              |
| c7-core           | `packages/connectors/c7/c7-core`, the Camunda 7 REST family's core: selection, inspect, status, plans, engine REST rules                                           |
| c8-core           | `packages/connectors/c8/c8-core`, the Camunda 8 family's core: `C8Runtime`, `ClusterStatus`, `ClusterInspection`, `InstanceWatch`, the version floor, `C8Failures` |
| `src/cli`         | Selects the adapter and registers its commands                                                                                                                     |

dependency-cruiser enforces the boundaries (`pnpm lint:architecture && pnpm lint:architecture:cli`):

- `workflow` imports `engine-port`, `@miragon/pulse-c7-core` and `@miragon/pulse-migration-plan`,
  never `engines` or `api`, and turns c7-core's steps and reasons into the CLI's lines and errors.
  Only `operation/dates.ts`, `operation/variables.ts` and `http/errors.ts` import c7-core too.
- Only `engines/<name>/adapter.ts` imports `api`. Only `api/camunda8-rest` and `engines/camunda8`
  import c8-core and engine-core.
- Adapters do not import each other. An API does not import another API.
- `engine-port` imports types only. `api`, `engine-port` and `engines` use no Node built-ins.
- Only the adapters and `src/catalog/catalog.ts` read the generated catalog.

## From spec to request

The commands are data. A generator turns the OpenAPI spec into one catalog that every engine
shares. The selected adapter hands it to the CLI, which registers commands, help and `describe` from
it and sends requests through the transport `@miragon/pulse-http`.

```mermaid
flowchart LR
  spec["c7-core generate<br/>api.json + patches.json:<br/>patched spec, route table"] --> gen["pnpm catalog<br/>scripts/catalog"]
  gen --> catalog["src/generated<br/>catalog.json"]
  catalog -- loaded by --> adapter["src/engines/&lt;engine&gt;/adapter.ts"]
  adapter --> cli["src/cli<br/>commands, help, describe"]
  cli --> http["operation + http<br/>request, auth, errors<br/>over @miragon/pulse-http"]
  http -- HTTP --> engine["Engine<br/>/engine-rest"]
```

## Selecting the engine

`run.ts` picks the adapter before it registers a single command. Only then do commands, help and
`describe` match the catalog of that engine.

```mermaid
flowchart LR
  argv["--flavor"] --> pick{first set}
  env["PULSE_CLI_FLAVOR"] --> pick
  profile["profile.flavor"] --> pick
  pick -- none --> default["camunda7"]
  pick --> adapter["ENGINES[flavor]"]
  default --> adapter
  adapter --> program["createProgram: commands, help, describe"]
```

A config file that cannot be read does not stop the selection: the CLI falls back to `camunda7`,
and the command reports the problem when it reads its configuration.

The adapter names the API dialect of its engine, and every command that runs names the dialects it
serves. A run whose engine speaks another fails with `DIALECT_NOT_SERVED` before the command's
action starts.

## A workflow command

```mermaid
sequenceDiagram
  participant W as workflow (retry)
  participant P as EnginePort
  participant A as camunda7-rest
  participant E as Engine
  W->>P: call("setJobRetries", input)
  P->>A: same call (adapter passes through)
  A->>E: PUT /job/{id}/retries
  E-->>W: result or engine error
```

The decisions behind this: [Architecture decisions](adr/).
