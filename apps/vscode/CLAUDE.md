# CLAUDE.md (apps/vscode)

Guidance for agents working on Pulse for VS Code: the extension `pulse` (Marketplace id
`miragon-gmbh.pulse-cockpit`), an engine-neutral runtime view for process engines inside VS Code,
and on the runtime view and the C7 and C8 adapters it shares with Pulse for Orca. It is an interface
app of the Pulse monorepo. The repository's package rules hold here (the root `CLAUDE.md`: layout
and naming, the dependency edges of invariant 8, the ratchets, Verification), and so do the root's
rules that name the editors (the design system, invariant 6's parity row, terms and counts,
invariant 7's one home per engine REST rule); the webview also follows `packages/core/ui/CLAUDE.md`,
its section "The editors' webview" and the density, tones, numbers and icons of every surface. The
rest of the MCP invariants is written for the MCP server, its modules and its widgets, and this file
replaces it for the extension.

## Commands

The commands, what to build before them, Chromium for the webview tests, podman and the README's
demo GIF: [CONTRIBUTING.md](CONTRIBUTING.md#development). While you iterate, `pnpm test:one` runs
the files you touch, then `pnpm exec turbo run typecheck test lint --filter=pulse-cockpit...` the
extension and what it bundles. Run `test:engines`, `test:e2e` and `docs:screenshots` only when the
change touches the adapter or the contract, the VS Code flows or the screens.

`engine:up` seeds the fixed conformance world that the e2e test asserts on; do not change it
for manual testing. Both e2e suites drive VS Code through one driver
(`apps/vscode/scripts/support/e2e-driver.mjs`: it starts VS Code isolated, waits for the palette to
list a command before it runs it and for an input box or a quick pick by its title before it
answers; `panelOpenedBy` reads the panel a step opens in the webview that step added, never in
the one it hides, which VS Code drops under the wait). The Camunda 7 suite
(`apps/vscode/scripts/e2e.mjs`) tells by its telemetry which engine `engine:up` started, Operaton
or CIB seven, copies `apps/vscode/dev/host/workspace` into a temporary workspace with that
engine's profile (`local-operaton` or `local-cibseven`) and holds the tree to its product. The
Camunda 8 suite (`apps/vscode/scripts/e2e-c8.mjs`) reads the cluster the
C8 adapter's `c8:up` started, tells its security from its answers, writes that script's profile
(`node packages/connectors/c8/c8-adapter/scripts/c8.mjs profile --security <s>`) into a temporary
workspace, signs in with Set Credentials and, on the OIDC stack, walks Add Engine. CI runs them as
the job `vscode-e2e` of `.github/workflows/ci.yml` (`VS Code e2e (<flavor>)`) and the job
`vscode-e2e` of `.github/workflows/engines-camunda8.yml` (under `Engines (Camunda 8)`), both read
by the check `Engines`; their legs and what pins them stand in
[the guardrails record](docs/adr/guardrails.md#decision). Manual and exploratory scenarios belong
in `apps/vscode/scripts/sandbox/scenarios.mjs`; keep the business keys in
`apps/vscode/sandbox/README.md` in step with it. Those of Camunda 8 belong in
`apps/vscode/scripts/sandbox-c8/scenarios.mjs`: `apps/vscode/test/architecture/sandbox-c8-charter.test.ts`
holds the business keys of each row of `apps/vscode/sandbox-c8/README.md` to the scenarios it
cites by their tag (`charter`) and each cluster's counts to the catalogue, and `apps/vscode/test/architecture/sandbox-c8.test.ts` the
profiles, ports, workers and stack traces to it and the scripts' element ids to the latest
deployed models. How the Camunda 8 sandbox starts its clusters and on which ports: that README.

## Where code goes

Pulse for VS Code is the VS Code host of the runtime view (`packages/core/runtime-view`, its layers
in its README) that Pulse for Orca hosts too, over the engine contract of
`@miragon/pulse-engine-core` and one adapter per dialect family, the C7 adapter
(`packages/connectors/c7/c7-adapter`) and the C8 adapter (`packages/connectors/c8/c8-adapter`),
which retries an incident and changes a variable where a profile says `"readOnly": false` (its
cancel of a root instance no panel offers). This app holds only the VS Code wiring.

| You want to…                                                                                 | Put it in                                                                                                                                                                                                                                                                                            | Never                                                  |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Add an engine question                                                                       | `packages/connectors/engine/engine-core` (port + read model + a conformance law + a saboteur), which the runtime view and the adapter import                                                                                                                                                         | engine words in the contract                           |
| Add a write                                                                                  | a write port in engine-core with laws registered on their own and saboteurs; policy and confirmation per `apps/vscode/docs/adr/writes.md`                                                                                                                                                            | authority in a webview intent                          |
| Interpret runtime data (grouping, view models, panel behaviour)                              | `packages/core/runtime-view/src/core`                                                                                                                                                                                                                                                                | `vscode`, DOM, Node, engine words                      |
| Change what the webview shows                                                                | `packages/core/runtime-view/src/core/protocol` (types) and `packages/core/runtime-view/src/webview`                                                                                                                                                                                                  | logic in the webview, `--vscode-*` colours             |
| Change the board file format (widgets, filters, columns, limits, the parser's problems)      | `packages/core/board/src/format` (its README), its JSON Schema `packages/core/board/schema/board.schema.json` with it, copied to `apps/vscode/schemas/board.schema.json`                                                                                                                             | a copy in the runtime view or a host                   |
| Change the migration plan file format (keys, ids, versions, the parser's problems)           | `packages/core/migration-plan/src` (its README), its JSON Schema `packages/core/migration-plan/schema/migration-plan.schema.json` with it, copied to `apps/vscode/schemas/migration-plan.schema.json`                                                                                                | a copy in the runtime view, a host or the CLI          |
| Change what a board reads or counts (tiles, totals, the sub-process roll-up)                 | `packages/core/board/src/builder` (`BoardBuilder`), serialized by the core's `packages/core/runtime-view/src/core/boards`                                                                                                                                                                            | text in the builder; a copy in a surface               |
| Change what the engine tab counts or how it orders and filters its processes                 | `packages/core/screens/src/builder` (`EngineScreen`) and `packages/core/screens/src/format` (`ProcessFilter`), read by `packages/core/runtime-view/src/core/views/engine-view-builder.ts`                                                                                                            | text in the builder; a copy in a surface               |
| Change what an instance view counts, marks or lists (incidents, waits, path, calls, strip)   | `packages/core/screens/src/builder` (`InstanceScreen`), worded in English by `packages/core/runtime-view/src/core/views/instance-view-builder.ts` (its taken flows its own)                                                                                                                          | text in the builder; a copy in a surface               |
| Change what a definition view counts or lists (versions, badges, calls, instance list)       | `packages/core/screens/src/builder` (`ProcessScreen`, `InstanceList`), worded in English by the core's `definition-view-builder.ts` and `instance-list-query.ts`                                                                                                                                     | text in the builder; a copy in a surface               |
| Change how the engine tab's process list looks or reads (columns, scopes, search, its words) | `packages/core/blocks/src/screens` and `packages/core/blocks/src/messages`, with the webview's slots in `packages/core/runtime-view/src/webview/screens/process-slots.tsx`                                                                                                                           | a column or a word in the webview; a copy in a surface |
| Change how an instance view looks or reads (its facts, strip, cards, tables, legend, words)  | `packages/core/blocks/src/screens/instance` and `packages/core/blocks/src/messages`, with the webview's slots in `packages/core/runtime-view/src/webview/screens/instance-slots.tsx` (a write a slot of the block that shows it)                                                                     | a column or a word in the webview; a copy in a surface |
| Change how a definition view looks (its picker, filter bar, dialog, table, badges, words)    | `packages/core/blocks/src/screens/process` and `packages/core/blocks/src/messages`, with the webview's slots in `packages/core/runtime-view/src/webview/screens/instance-list.tsx`                                                                                                                   | a column or a word in the webview; a copy in a surface |
| Change how a board's tiles look or read (titles, columns, notes, a problem's words)          | `packages/core/blocks/src/board` and `packages/core/blocks/src/messages`, with the webview's slots in `packages/core/runtime-view/src/webview/screens/board/board-slots.tsx` and the MCP cockpit's board route with its own (`packages/connectors/engine/engine-connector/src/widgets/board`)        | a tile in the webview; a copy in a surface             |
| Talk to Operaton / CIB seven / Camunda 7                                                     | `packages/connectors/c7/c7-adapter/src` (`C7Adapter`, the commands, `C7BpmnDialect`, the wire in `src/engine-rest`); every read of the contract (`C7Runtime`) and the reads the commands check before a write in `@miragon/pulse-c7-core/runtime`, the engine REST rules in `@miragon/pulse-c7-core` | imports from core, webview or host; a copy             |
| Talk to Camunda 8 (the Orchestration Cluster REST API)                                       | `packages/connectors/c8/c8-adapter/src` (`C8Adapter`, the wire behind the transport port of `@miragon/pulse-c8-core`, the words of its failures, `C8BpmnDialect`); every read of the contract in c8-core's `C8Runtime`                                                                               | a client library, a copy of the transport              |
| Add an engine family                                                                         | `packages/connectors/<family>/<family>-adapter` with a class implementing `EngineAdapter` and bringing its `BpmnDialect` + an `*.engine.test.ts` running the `ConformanceKit` (`@miragon/pulse-engine-core/testing`) + one entry in each composition root's record for the host kit's `EngineRoot`   | branching on engines anywhere else                     |
| Read the local `.bpmn` model or find the implementing code                                   | `packages/core/runtime-view/src/model` (behind `ModelSource` / `CodeLocator`, in the vocabulary of the adapters' `BpmnDialect`s), per `apps/vscode/docs/adr/local-sources.md`                                                                                                                        | moddle or bpmn-modeler libs anywhere else              |
| Add a port only the editor hosts need                                                        | `packages/core/runtime-view/src/ports` (`EngineAdapter`, `EngineWebUi`, `EngineCli`, `BpmnDialect`, `ModelSource`, `CodeLocator`, `WorkspaceFiles`)                                                                                                                                                  | an IDE port in engine-core                             |
| Share a host rule (targets, policies, the write audit, titles)                               | `packages/core/runtime-view/src/host-kit`                                                                                                                                                                                                                                                            | `vscode`, an editor's API                              |
| Wire VS Code                                                                                 | `apps/vscode/src/host`                                                                                                                                                                                                                                                                               | business rules                                         |

The dependency rules are closed-world, one config per package (`apps/vscode/.dependency-cruiser.cjs`,
`packages/core/runtime-view/.dependency-cruiser.cjs`,
`packages/connectors/c7/c7-adapter/.dependency-cruiser.cjs`,
`packages/connectors/c8/c8-adapter/.dependency-cruiser.cjs`): an import that is not explicitly
allowed fails its `pnpm lint:architecture:<package>` with a message that says where it belongs
(dependency-cruiser reports it as `not-in-allowed` and takes the wording from the forbidden rule of
that name, which never fires itself), and each named rule says why it forbids its edge. The
picture with its reasons, the composition root and the host kit's reading of the project files
are `apps/vscode/docs/adr/architecture.md`; what each layer of the runtime view imports of the
shared packages, which tests hold the protocol's copies of their JSON forms and how the webview
builds, `packages/core/runtime-view/README.md` and the README of each layer; the webview on
pulse-ui and the building blocks (D9), `apps/vscode/docs/adr/ui-foundation.md`; the adapters'
wires, `apps/vscode/docs/adr/c7-adapter.md` and `apps/vscode/docs/adr/c8-adapter.md`. Ports, core,
webview, host kit and host stay engine-neutral.

## Rules

- No comments in code. Names, types and small functions carry the intent. The lint rule
  (`pulse-vscode/no-comments`) cannot be disabled inline.
- Classes, not module functions: one class per file, public methods before private ones,
  ports implemented with `implements`, static utility classes per topic, ports and I/O seams
  through the constructor. See `apps/vscode/docs/adr/code-structure.md`.
- Budgets: complexity 10, 300 lines per file, 60 per function, 4 parameters, 20 statements; a
  test file 400 lines (the longer ones of 2026-11-28 in the package's `eslint-suppressions.json`,
  which only shrinks). Split instead of raising.
- The webview and its tests (`packages/core/runtime-view/src/webview`,
  `packages/core/runtime-view/test/webview`) follow `eslint-plugin-react-hooks`'
  `recommended-latest`, the React Compiler rules included, as the version the workspace pins
  defines them (D9's follow-up to the switch, `apps/vscode/docs/adr/ui-foundation.md`): no ref
  read or written during render (an effect reads the latest props through `useEffectEvent`), no
  setState in an effect's body (derive the value while rendering; an effect writes only to what
  React does not render, such as the text of a live region), a pure render, no mutation of props,
  state or a hook's result (the hook that owns a ref writes it), dependencies as written. Every
  rule of the set is an error there, its warnings (`exhaustive-deps`, `incompatible-library`,
  `unsupported-syntax`) included, and the rest of the editor trees keeps the set off (why both:
  the guardrails record's Decision). A finding is fixed, never suppressed (`noInlineConfig`);
  `apps/vscode/test/architecture/lint-rules.test.ts` holds every rule of the set to an error on the
  webview and its tests and off elsewhere, read from the resolved config, and lints probes for the
  rules of hooks and six more of the set.
- Strict TypeScript (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`).
- Thresholds only move one way, as every ratchet of the repository: the coverage floors (the
  `vitest.config.ts` of the runtime view, of the adapters and of this app) and the webview bundle
  budget (`apps/vscode/test/__golden__/bundle-budget.json`). Do not delete tests. An exception to
  a guardrail is a human's decision in review, never your own edit.
- This app's floors measure the host but `apps/vscode/src/host/extension.ts` and
  `apps/vscode/src/host/pulse-extension.ts`, which only the smoke test runs; the config holds no
  comment (`pulse-vscode/no-comments`), so why stands in the guardrails record's Consequences. A
  host's test of a rule of the host kit counts for no floor (a host measures its own `src` only):
  the rule's test goes under `packages/core/runtime-view/test/host-kit/` (the runtime view's
  README).
- The adapters' error-path goldens (`packages/connectors/c7/c7-adapter/test/goldens/`,
  `packages/connectors/c8/c8-adapter/test/goldens/`, their cases in each one's
  `test/__golden__/error-paths/`, the C8 adapter's second table for the cases of Camunda 8 alone)
  change only through each one's `golden:update` (refused in CI), never by hand. The MCP server
  keeps copies of the C8 adapter's case file and cluster world
  (`apps/mcp-server/test/engine-goldens/error-cases-c8.ts`,
  `apps/mcp-server/test/engine-goldens/c8-cluster-world.ts`), which
  `scripts/error-path-goldens.test.mjs` holds equal: a change to one changes the other in the same
  commit.
- A new gate is a rule in a standard tool (ESLint, dependency-cruiser, knip, tsc, Vitest) or
  a test. A rule you write proves it bites with a case in the `test/architecture` of the package
  whose rule it is;
  see `apps/vscode/docs/adr/guardrails.md`.
- `.pulse.json` and the CLI's user config are read through the host kit with Pulse's profile
  format, `@miragon/pulse-profile` (`TargetsParser`, `EditorAuth`, `TargetMerge`, which Pulse for
  Orca runs too: `apps/vscode/docs/adr/architecture.md`, its fixtures' tests under
  `packages/core/runtime-view/test/host-kit/`). A profile the format takes is a target or a named
  problem; a value the format refuses never becomes an engine. Every VS Code a harness starts and
  the host's unit tests read the CLI's user config in a temporary folder, never the one of whoever
  runs them (`apps/vscode/test/architecture/harness-isolation.test.ts`, its isolation in
  `apps/vscode/docs/adr/guardrails.md`).
- When you change a boundary, the contract, the protocol or a dependency, update the matching
  record in `apps/vscode/docs/adr/` in the same commit; the records cover the runtime view and
  the adapter, which both editor hosts run.
- The webview's colours are the roles pulse-ui maps onto the Miragon tokens; the diagram's canvas
  keeps its vendored copies in `packages/core/runtime-view/src/webview/theme/` (`cd-canvas.css`, and
  `cd-tokens.generated.json`, which the renderer's paint constants are pinned to by
  `packages/core/runtime-view/test/webview/canvas-tokens.test.ts`): re-copy them with
  `brand-assets.mjs`, never edit (`.miragon/brand-assets.yaml`). pulse-ui's brand gates scan the
  webview and the texts of the runtime view, the host, the board format and the migration plan
  format, and the product's words those of the building blocks too
  (`apps/vscode/test/architecture/brand-gates.test.ts`, `product-words.test.ts`, the files of the
  12 px allowance listed there with their reason), and no raw colour stands outside the renderer's
  paint constants in `diagram/canvas-roles.ts`.
- UI text is English and follows the English rules of the brand tone: sentence case, active
  voice, no dash as a connector. It promises no later feature: the promise scan of
  `product-words.test.ts` (its words in `apps/vscode/test/architecture/support/promise-words.ts`,
  which Pulse for Orca's gate holds word for word) reads the texts of the runtime view, the host,
  the packages whose texts both editors show and the manifest, board and migration plan schemas;
  a state text such as "Not called yet" keeps its word only as an allowance with its reason, and
  an allowance that spares nothing fails.
- The .vsix ships `THIRD_PARTY_LICENSES.txt` beside `LICENSE` (the root's Contracts;
  `.vscodeignore`, and the package job of `ci.yml` and the release's check in
  `publish-vscode-extension.yml` name it, one list), read from the metafiles of both builds and
  from what the webview's Tailwind step inlines (`inlinedStylesheets`).
  `apps/vscode/test/architecture/third-party-licenses.test.ts` fails while it misses a work or
  lists one the bundles hold no more: a bump of a bundled package runs
  `pnpm --fail-if-no-match --filter pulse-cockpit third-party-licenses` in its pull request.
- The Claude Code plugin `pulse-boards` (`apps/vscode/skills/pulse-boards`, listed in the
  repository's `.claude-plugin/marketplace.json` beside the CLI's and the MCP server's) holds the
  skill that writes a board file, for users of Pulse, never of this repository: it names no path of
  the repository and checks a file with the published `@miragon/pulse-board`. Its plugin root is
  the skill's folder, as the CLI's, its `plugin.json` carries the release's version
  (`release-please-config.json`), the .vsix never ships it (`.vscodeignore`), and the job "Claude
  Code plugins (validate)" of `ci.yml` validates it and holds its version to the extension's. A
  change to the board format (widgets, props, filters, limits) updates its `SKILL.md` in the same
  pull request.
- Commit messages are Conventional Commits with the scope `vscode`.
- Model BPMN only with the bpmn CLI (`npx -y @miragon/bpmn-cli@0.7.0`), never by hand; the
  conformance world's element ids are fixed.
