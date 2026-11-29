# Host

The VS Code host of Pulse: it turns configured engines into connections and shows them in
trees, the status bar and webview panels. The Marketplace page is [MARKETPLACE.md](../../MARKETPLACE.md).

## Why

Only this package uses the VS Code API, so the core's sessions also run in the browser dev host.
It wires and decides trust (targets, writes, confirmation); runtime-data rules live in `core`.

## How it works

```mermaid
flowchart TB
  file(["targets file"]) -- "1: targets" --> conn["connection per target"]
  secrets(["SecretStorage"]) -- "1: credentials" --> conn
  adapter{{"engine adapter"}} -- "2: runtime, commands" --> conn
  conn -- "3: connections" --> ui(["trees, status bar"]) & panel["panel"]
  webview(["webview"]) <-- "4: intents, state" --> panel
  panel <-- "5: intents, host actions" --> session{{"core session"}}
```

1. It finds every `.pulse.json` and the CLI's user config (`TargetDiscovery`, `UserConfigFile`), the host kit's `TargetMerge` decides the engines from them (its `TargetsParser` reads each), and it takes each target's login from SecretStorage.
2. The host kit's `EngineRoot`, which the composition root builds over one adapter per dialect, picks the adapter of the target's dialect; it supplies runtime and commands.
3. Trees, status bar and panels show the connections; a reload rebinds open panels.
4. The webview sends intents and gets the complete panel state back.
5. A core session handles each intent and asks the panel for dialogs, other panels or links.

```mermaid
flowchart LR
  session{{"core session"}} -- "1: confirm" --> dialog(["confirm dialog"])
  session -- "2: write" --> audited["audited commands"]
  dialog & audited -- "3: audit line" --> log(["output channel"])
```

1. A write is confirmed by environment: not at all, a modal, or a modal plus typing the host.
2. Confirmed, the session writes through audited commands, present only where writes are allowed.
3. Each answer and each write leaves one line in the "Pulse" output channel, never values.

## Where things are

- `apps/vscode/src/host/pulse-extension.ts`: wiring on activation; `apps/vscode/src/host/composition-root.ts`: the adapters
- `apps/vscode/src/host/connections`: finding the project files and the CLI's user config and wiring the connections (`TargetDiscovery`, `UserConfigFile`, `ConnectionRegistry`); the rules they apply (targets, logins, write policy, audit) are the runtime view's host kit (`packages/core/runtime-view/src/host-kit`)
- `apps/vscode/src/host/panels`: webview panels and their host actions (`PanelManager`, `VsCodePanelEffects`)
- `apps/vscode/src/host/commands`, `apps/vscode/src/host/explorer`: one class per command, the Engines tree; _Add Engine_ asks the host kit's engine setups step by step (`SetupSteps` over the `Prompts` port)

## Rules

- In `apps/vscode/src/host/`, only `composition-root.ts` imports an adapter (dependency-cruiser, `pnpm lint:architecture:vscode`)
- Engine words only in `composition-root.ts`, and in the host kit only in its project file's parser and its engine setups (ESLint `no-restricted-syntax`)
- One class per file; `activate` and `deactivate` are the only module functions (ESLint)

## Build and test

`pnpm --filter pulse-cockpit run build` bundles the host and the webview into `dist/` (`apps/vscode/scripts/build.mjs`).
`pnpm --filter pulse-cockpit test` runs `apps/vscode/test/host/` on a `vscode` fake; `test:smoke` and `test:e2e` start a real VS Code. Each of them reads the CLI's user config in a temporary folder, never yours.

## More

[architecture](../../docs/adr/architecture.md) · [writes](../../docs/adr/writes.md) · [code structure](../../docs/adr/code-structure.md) · [guardrails](../../docs/adr/guardrails.md)
