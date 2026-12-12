# Pulse's architecture in pictures

The decisions behind these pictures are in [docs/adr](adr/README.md); this page shows
how the parts fit together.

## 1. Who talks to whom, about what, and how

```mermaid
flowchart TB
  user([Developer])
  subgraph window [VS Code window]
    direction LR
    workbench["Trees, commands, status bar, .bpmn editor"]
    webview["Webview panels: React on pulse-ui and bpmn-js"]
  end
  subgraph host [Extension host: one Node process]
    extension["extension: wiring, connections, write policy"]
    core["core: panel sessions, view builders"]
    subgraph adapters [Adapters: one per dialect family]
      direction LR
      c7[c7-adapter]
      c8[c8-adapter: reads, retry, variable change, cancel]
      next["adapter for the next engine"]
    end
  end
  subgraph local [Local state]
    direction TB
    files[("targets file, .bpmn files, settings")]
    secrets[("SecretStorage")]
    audit[("Output: Pulse")]
  end

  c7engines["Operaton, CIB seven, Camunda 7: /engine-rest"]
  c8cluster["Camunda 8: /v2, its token endpoint"]
  webui["Cockpit or Operate in the browser"]

  user --> workbench & webview
  workbench <-- "1: tree items, commands" --> extension
  webview <== "2: intents out, state in" ==> extension
  extension -- "7: targets, models, frames" --> files
  extension -- "8: credentials" --> secrets
  extension -- "9: one line per write" --> audit
  extension <-- "3: intent in, host actions out" --> core
  extension -- "5: a target becomes runtime, commands, web UI" --> adapters
  extension -. "10: web UI link" .-> webui
  core -- "4: questions and writes, read models back" --> adapters
  c7 -. "6: REST JSON" .-> c7engines
  c8 -. "6: REST JSON, tokens" .-> c8cluster
  c7 ~~~ webui
  classDef planned stroke-dasharray: 5 5
  class next planned
```

Thin lines are calls inside a process (the VS Code API or a port), thick lines are
messages to another process, dotted lines leave the machine. The dashed box is where the
next engine plugs in: one more adapter package and one entry in the composition root.

| #   | Who → whom                      | About what                                                                                                                                   | How                                                                                                                                                                                                            |
| --- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | VS Code ⇄ extension             | engines and processes in the trees, commands, the status bar, the `.bpmn` file in the editor                                                 | VS Code API (`TreeDataProvider`, commands)                                                                                                                                                                     |
| 2   | webview ⇄ extension             | intents out (`ready`, `filterInstances`, `openCall`, `retryIncident`, …); the complete panel state with a revision back                      | `postMessage`, JSON, checked by `MessageGuards`; the webview drops stale revisions                                                                                                                             |
| 3   | extension ⇄ core                | the intent for a panel session; host actions back: open a panel, pick an instance, confirm a write, copy, open the web UI                    | method calls: `Panel.handle`, `PanelEffects`                                                                                                                                                                   |
| 4   | core → adapter                  | engine questions and writes; read models back, or a `RuntimeError`                                                                           | the port `ProcessRuntime` and the write ports the engine answers (`EngineCommands`), async                                                                                                                     |
| 5   | extension → adapter             | a configured target becomes a runtime, commands (wrapped in the audit) and web UI links                                                      | `EngineAdapter`, only in `composition-root.ts`                                                                                                                                                                 |
| 6   | c7-adapter → C7 family          | definitions, instances, incidents, variables; retries and variable changes                                                                   | HTTP(S) REST `/engine-rest` through `@miragon/pulse-http` over VS Code's `fetch`, basic auth; no redirects, the profile's `timeout` (else 60 s), 64 MiB                                                        |
| 6   | c8-adapter → Camunda 8          | definitions, instances, incidents, variables, wait states; an incident's retry, a variable's change                                          | HTTP(S) REST `/v2` through `@miragon/pulse-http`, two writes, basic auth, client credentials (`/oauth`) or a person's sign-in; no redirects, the profile's `timeout` (else 60 s; a token at most 30 s), 64 MiB |
| 7   | extension → your files          | the engines to show, the model to compare with a deployed version, stack frames to link to your sources                                      | `.pulse.json` (watched), `.bpmn` files, `pulse.*` settings                                                                                                                                                     |
| 8   | extension → SecretStorage       | user name and password, or a client's ID and secret, per target, bound to the origins of the endpoint and token endpoint; a sign-in's tokens | VS Code `SecretStorage`                                                                                                                                                                                        |
| 9   | extension → output channel      | one audit line per confirmation and per write, without values                                                                                | the "Pulse" output channel                                                                                                                                                                                     |
| 10  | extension → the engine's web UI | the shown version or instance, or the engine's start page                                                                                    | `vscode.env.openExternal` with a URL built from the target's `cockpitUrl`                                                                                                                                      |

Pulse reads what an engine is running and shows it next to the models. Writes
(retry an incident, change a variable) are guarded and audited
([writes.md](adr/writes.md)). Each package has a README with its own picture:
[engine contract](../../../packages/connectors/engine/engine-core/README.md), [ports](../../../packages/core/runtime-view/src/ports/README.md), [core](../../../packages/core/runtime-view/src/core/README.md),
[webview](../../../packages/core/runtime-view/src/webview/README.md), [extension](../src/host/README.md),
[c7-adapter](../../../packages/connectors/c7/c7-adapter/src/README.md), [c8-adapter](../../../packages/connectors/c8/c8-adapter/src/README.md).

## 2. Ports and adapters

The core never knows which engine it talks to. It calls the ports of the contract; an
adapter per dialect family implements them.

```mermaid
flowchart LR
  subgraph driving [Driving side]
    ui[VS Code UI: trees, commands, status bar]
    webview[Webview: React on pulse-ui and bpmn-js]
  end
  subgraph neutral [Engine-neutral]
    extension[extension: composition root, connections, panel hosts]
    core[core: panels, views, drift]
    subgraph ports [ports: engine-core and the runtime view's ports]
      adapterPort{{EngineAdapter: connect}}
      runtime{{ProcessRuntime: read}}
      commands{{write ports: EngineCommands}}
    end
  end
  subgraph driven [Driven side: classes that implement the ports]
    next["adapter for the next engine"]
    c7Adapter[c7-adapter: C7Adapter]
    c7Commands[c7-adapter: C7ProcessCommands]
    fake[engine-core testing: FakeEngine]
    c7Runtime[c7-core: C7Runtime, in the C7 adapter]
    c8Adapter[c8-adapter: C8Adapter]
    c8Runtime[c8-core: C8Runtime and C8Commands, in the C8 adapter]
  end

  ui --> extension
  webview <-- intents in, state out --> core
  extension --> core
  extension -- one adapter per engine kind --> adapterPort
  core --> runtime
  core --> commands
  adapterPort -.-> c7Adapter & c8Adapter & next
  commands -.-> c7Commands & fake
  runtime -.-> fake & c7Runtime & c8Runtime
  classDef planned stroke-dasharray: 5 5
  class next planned
```

- **Contract:** the engine's ports are interfaces of the engine contract
  (`packages/connectors/engine/engine-core/src/ports`, the engine family's core
  `@miragon/pulse-engine-core`); what they exchange are read models
  (`packages/connectors/engine/engine-core/src/model`). The runtime view
  (`packages/core/runtime-view`) imports them directly; its `src/ports` holds `EngineAdapter` and
  the local ports. No engine word appears in them.
- **Adapters:** a class per role (`C7ProcessCommands implements ProcessCommands`, every write
  port, …; the C7
  adapter's runtime is c7-core's `C7Runtime implements ProcessRuntime`, the C8 adapter's c8-core's
  `C8Runtime`), and each
  brings the BPMN vocabulary of its vendor (`BpmnDialect`) for the local model reader. The host
  kit's `EngineRoot`, which each composition root builds over one adapter per dialect, picks the
  adapter by the target's `engine` and is the only place that does.
- **Core:** panel sessions and view builders work on read models only; the webview
  renders the view models the core sends.

## 3. Packages and the imports they may make

```mermaid
flowchart TB
  extension --> core
  extension --> hostKit[host-kit]
  extension --> ports[ports]
  extension -- bundled --> engineCore["@miragon/pulse-engine-core"]
  extension -- composition root only --> adapterC7[c7-adapter]
  extension -- composition root only --> adapterC8[c8-adapter]
  hostKit -- connections only, bundled --> profile["@miragon/pulse-profile"]
  hostKit --> core
  ports --> engineCore
  core --> ports
  core --> engineCore
  webview -- types only --> protocol[core/protocol]
  adapterC7 --> ports
  adapterC7 --> engineCore
  adapterC7 -- bundled --> c7Core["@miragon/pulse-c7-core"]
  adapterC8 --> ports
  adapterC8 --> engineCore
  core -- bundled --> tones["@miragon/pulse-ui/tones"]
  webview -- bundled --> tones
  core -- bundled --> format["@miragon/pulse-ui/format"]
  webview -- bundled --> format
  webview -- shared building blocks --> kit["@miragon/pulse-ui and its theme.css"]
```

Every import edge not drawn fails the closed world of its package (dependency-cruiser:
`pnpm lint:architecture:vscode`, `:runtime-view`, `:c7-adapter`, `:c8-adapter`). The layers live
in the runtime view (`packages/core/runtime-view`) and the adapters
(`packages/connectors/c7/c7-adapter`, `packages/connectors/c8/c8-adapter`), which Pulse for Orca
hosts too, and esbuild bundles each workspace package that reaches the extension. engine-core, the
core of the engine family, holds the contract every engine dialect implements, the language they
answer in, and is the runtime view's one contract: its ports, core, model reader and host kit, the
adapters and the host import its main entry (its kit and fake only in tests and the dev hosts).
c7-core is the core of the Camunda 7 REST dialect family c7, the workflow domain the CLI and the
MCP server run too: only the C7 adapter imports it. `@miragon/pulse-profile` is Pulse's profile format, which the CLI
reads its files with too: only the host kit's connections import it, through its main entry, to
read `.pulse.json`. `@miragon/pulse-ui/tones` and `@miragon/pulse-ui/format` are
Pulse's UI foundation without React: the tone vocabulary and the one tone per situation, and the
formatters for times, durations, counts and short ids, both as the MCP widgets show them. The
core and the webview may import the tones, only their label helpers the formatters (they set the
locale). The webview alone may also import pulse-ui's React kit and its `theme.css`, for the
building blocks the surfaces share; with its switch to React on pulse-ui (D9) it builds its screens
on the kit. The core, the ports, the model reader and the host kit import nothing else of pulse-ui
(`apps/vscode/docs/adr/ui-foundation.md`).

## 4. One adapter for Operaton, CIB seven and Camunda 7

Operaton and CIB seven are forks of Camunda 7 and keep its REST API. So one adapter
serves all three, and the conformance kit proves it on Operaton and CIB seven in CI (Camunda 7
passed on 7.24.0 until its image left Docker Hub in November 2026). Camunda 8 is a
different engine (Zeebe) with a different API, so it has an adapter of its own, the C8 adapter
(`packages/connectors/c8/c8-adapter`, [c8-adapter.md](adr/c8-adapter.md)), which reads and never
writes.

```mermaid
flowchart LR
  subgraph adapter [c7-adapter]
    plug[C7Adapter: the runtime and the commands per connection]
    rest[src/engine-rest: the wire, the port over it, the writes]
  end
  core["c7-core: C7Runtime and its readers, the commands' reads, inspect, wait states"]
  rules["@miragon/pulse-engine-core: RootCauses"]
  subgraph family [Same REST API]
    camunda7[Camunda 7.24]
    operaton[Operaton 2.1]
    cibseven[CIB seven 3.0]
  end
  plug --> core
  plug --> rest
  core -- root cause --> rules
  core -- its port over EngineHttp --> rest
  rest -- HTTP /engine-rest --> family
```

| Question                             | Answer                                                                                                                                                                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the C7 adapter cover all three? | Yes: all 81 read laws, 8 tenant laws, 2 job laws and 17 command laws pass on Operaton 2.1.5 and CIB seven 3.0.0; Camunda 7.24.0 passed until its image left Docker Hub                                                                                     |
| Do we need an adapter per fork?      | No, only per API family                                                                                                                                                                                                                                    |
| What does a new dialect family need? | A package `packages/connectors/<family>/<family>-adapter` with an `EngineAdapter` and its `BpmnDialect`, its conformance test, one entry in each composition root                                                                                          |
| Where does Camunda 8 stand?          | In the C8 adapter, from 8.9 on, the retry, the variable change and the cancel; the 51 read laws of 2026-11-17 pass on a local cluster (8.9 and 8.10, H2 and Elasticsearch, none, Basic and OIDC), all 55 on 8.10 with H2 and none; CI runs them since #531 |

## 5. Reading an instance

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

## 6. Retrying an incident

```mermaid
sequenceDiagram
  actor user as User
  participant view as Webview
  participant panel as core: InstancePanel
  participant host as extension: write policy, dialog, audit
  participant commands as IncidentRetries

  user->>view: Retry
  view->>panel: intent retryIncident(incidentId)
  panel->>panel: resolve against the shown snapshot
  panel->>host: confirm the write
  host->>user: dialog by environment (none, modal, type the host)
  user-->>host: confirm
  host-->>panel: confirmed
  host->>host: audit line for the answer
  panel->>host: retryIncident(id) through the audited commands
  host->>commands: retryIncident(id)
  commands-->>host: done, or RuntimeError "rejected"
  host->>host: audit line with the result, without values
  host-->>panel: done or the error
  panel-->>view: state: retried, checking again for a minute
```

## 7. How every adapter is proven

```mermaid
flowchart LR
  kit[ConformanceKit: 81 read laws, 17 command laws in a set per write port]
  kit --> fake[FakeEngine in memory]
  kit --> c7[C7Adapter on Operaton and CIB seven in containers]
  kit --> c8[C8Adapter on Camunda 8.9 and 8.10 in containers]
  saboteurs[Saboteurs: broken runtimes] -- each must fail its law --> kit
```

The same executable laws run against every implementation. A saboteur breaks one
behaviour on purpose; the kit has to catch it, so a law that passes everything would
show up.

## 8. Inside a package

Classes implement the ports and keep their helpers private; one class per file.
[code-structure.md](adr/code-structure.md) has the rules and a class diagram of how the
C7 adapter reads an instance.
