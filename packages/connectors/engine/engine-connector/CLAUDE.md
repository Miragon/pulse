# CLAUDE.md (packages/connectors/engine/engine-connector)

Rules for agents working on the engine module (`@miragon/pulse-engine-connector`): the `engine_*`
tools, the app-only `*_data` feeds, the chat's cockpit and the reads behind the web app's screens.
The root `CLAUDE.md` holds the invariants, `CONTRIBUTING.md` here where each part lives; this file
adds how to extend the module and what its reads, texts and views keep to. A path that does not
start at the repository's root is one of this package.

Work on `src/widgets` also needs `packages/core/ui/CLAUDE.md` and
`packages/core/widget-shell/CLAUDE.md`: neither loads by itself here.

## Add a tool, a feed or a route

**A tool.** Copy the shape of `engine_list_process_instances` in `src/tools/process-instances.ts`.

1. Put its Zod input into `src/schemas/`, so the client package carries no zod.
2. Register it in `src/tools/<domain>.ts` through the `register` handed in, with its annotations,
   `...engineParamShape` and a `category` that names the domain (nothing checks it).
3. State its mark, `dialects` (the compiler asks for it): `["c7"]` over the Camunda 7 client, whose
   handler is `withEngine(…)`, or `EVERY_DIALECT`, whose handler asks `resolveRuntimeEngine` with its
   `call` and rethrows a failed contract read through `contractToolError`, or the model loses its
   code and hint (`engine_process_stats` in `src/tools/process-numbers.ts` shows it; no gate sees a
   new tool without it).
   `apps/mcp-server/test/dialect-refusal.e2e.test.ts` fails until the tool is classified there.
4. Wire a new domain file in `src/tools/index.ts`; the engine list with `engine_status` and the
   ticket draft register in `src/plugin.ts`.
5. A write also names its `audit.targets` (`src/tools/write-audit.wire.test.ts`), the list it acts
   on among them: only a list named there makes a bulk write that is not destructive answer its plan
   first (`needsPlan`), and no gate sees one left out. It gets a case against the recording fake
   engine in `src/tools/test-support/write-cases*.ts` (`src/tools/write-tools.wire.test.ts`).
   A write that wraps an error keeps it as the `cause` and its caveat in the text, since the audit
   line reads `mayHaveApplied` there and the widget the caveat's words: a timeout or a proxy's 504
   stays an error that says the write may have applied
   (`src/tools/write-audit.answers.wire.test.ts`, where such a write adds a case).
6. A model tool that a view reads too takes `forViews: true` (`src/widget-reads.test.ts`).

**A feed.** Name it in `src/tool-names.ts` and list it, with its `dialects`, in `DATA_FEEDS`
(`src/data/feeds.ts`), a web app screen's in `SCREEN_FEEDS` (`src/data/screen-feeds.ts`).

**A route of the cockpit.** The compiler asks for every step but the feed:

1. its section in `CockpitView` and its data in `CockpitStartData` (`src/view-models.ts`);
2. its mark in `ROUTE_DIALECTS` (`src/view-models.dialects.ts`);
3. its one builder in `src/data/`, a cluster's in `src/data/contract/`, behind one feed in
   `src/data/route-feeds.ts`, listed as above;
4. its entry in `COCKPIT_ROUTES` (`src/data/routes.ts`), whose start reads that same feed
   (`src/data/cockpit-start.test.ts`, which wants the route in its `SEEDS`);
5. its case in `CockpitRoute` (`src/widgets/cockpit-app/routes.tsx`).

**A screen or board as JSON.** `engine_get_screen` and `engine_get_board` return what the feeds'
builders and floors give (`src/data/json-forms.ts`), never a builder of their own, so the model and
the page show the same numbers (`src/tools/screens.numbers.test.ts`).

## Reads and numbers

- A builder exported from `src/data/` has a case that breaks each of its reads
  (`src/data/honest-numbers.test.ts`); the test misses `src/data/screens/` and `src/data/contract/`,
  so review asks for one there.
- A board shows a failed read in its place, per engine and tile, instead of failing the call
  (`src/data/honest-numbers.degrade.test.ts`).
- Definition lookups come from `src/data/definition-info.ts`, never from an SDK call of a builder's
  own, so a key resolves alike in every view.
- No view payload carries BPMN XML, since some hosts hand `structuredContent` to the model: a view
  names the version it draws (`diagramDefinitionId`) and reads the XML from `engine_bpmn_xml_data`
  (`src/data/cockpit-start.test.ts`, on Camunda 7 alone).
- The server reads that XML through the one cache `src/lib/bpmn/definition-xml.ts`, or each view
  loads it again.
- A history read reads every version it counts, one with nothing running too
  (`src/data/element-counts.history.test.ts`).
- A list a core leaves whole for the CLI is capped here, never in the core, and each cut is named in
  `truncated` (`src/lib/core-adapter/composites.wire.test.ts`; a new uncapped list fails nothing).

## Expensive reads

Root invariant 7 says what stands on a floor. A new floor is a `screenFloor`
(`src/data/screens/screen-floor.ts`) or a cache of `src/lib/engine/per-engine.ts`; the tests here
hold the existing ones, review a new one.

- A cluster's floor is `shared`, since every caller reads it through the server's one client (a
  board's reads and the XML cache are kept per caller). Never share a Camunda 7 engine's: with
  passthrough auth the engine decides per token what a caller may read. `screenFloor` does both.
- A floor learns two facts from its own build (`src/lib/engine/build-record.ts`, its test): its
  answer ages from the oldest read it stands on, another floor's answer or a count another part of
  the call read among them, and an answer that misses a part is kept for no one, even where the
  engine refuses that part for good. A missing resource and the one failure kept (`keepFailure`, a
  cluster's list of processes past its cap, which would fail again) are answers, no gaps.
- It sees a gap only where the read that failed stands on a floor or goes through `optional`, or
  through the contract `enrichment` (`src/data/honest-numbers.test.ts`). A failure a build catches
  any other way it states by `keep`: a cluster's counts per element, a board and the process screen
  do, so their `keep` is not redundant. `readAt` states an age no build knows, as the time a range
  was fixed at.
- A view names the older of its reads in its bar, which no floor does for it
  (`src/data/statistics-floor.wire.test.ts`, `src/data/contract/shared-count-ages.test.ts`).
- A floor whose answer only identifies something (a diagram, the process or the tenants a key names)
  is `ageless`: what is built on it is no older for it. A further one is a decision
  (`src/lib/engine/ageless-floors.test.ts`).
- A read that waits its engine's turn whole (`createTurn`, `waitsTurn`: a Camunda 7 list by variable
  conditions) answers every call that joins it meanwhile, and its 30 s run from its turn.
- A floor whose answer a write changes takes `dropOnWrite`. A write the engine refused drops none.
  One with an unknown outcome drops them once, so one the engine applies later shows only when the
  next read's 30 s ran out. Once a write tool answered, or failed with its outcome unknown, these go
  on its engine for every caller of that replica (`src/data/floors-after-write.wire.test.ts`,
  `src/data/contract/cluster-floors.write.test.ts`), and the calls under way then share what
  they go on to read among themselves alone
  (`src/lib/engine/per-engine.calls-before-writes.test.ts`):
  - on both dialects the health, the engine screen's processes, the process a list names, the
    answers of `engine_process_stats` and `engine_activity_counts`, the first pages of the incident,
    job and task lists and the cause list's reads;
  - on Camunda 7 the definition statistics and the running counts per element;
  - on a cluster its incident scans, causes, jobs and counts, and the tenants a key names.
- These keep their 30 s after a write: the process screen, the instance lists, the variable names,
  the search, the web app's verdict and a board.
- A read that sorts or sums the engine's history (the process flow's Throughput, kept an hour) goes
  through `oneAtATime`, one per engine, since it loads the engine's database.

## Texts

- Tool results for the model are English only, since the server never knows the reader's locale: a
  verdict travels as data, the widget words it, and the server titles no view (a board carries its
  file's title).
- Every `engine_…` literal names a registered tool (`scripts/tool-name-refs.test.mjs`), or what
  calls it fails silently.
- A Camunda 8 failure names no variable, token endpoint URL or cluster URL, which would hand the
  model internal addresses; a new one gets its case in `src/lib/engine/c8-errors.test.ts`.
- A renamed export of `src/index.ts` or `src/widgets/index.ts` stays for a release as an alias whose
  `@deprecated` names what to use and the release it leaves in
  (`scripts/deprecated-aliases.test.mjs`; no gate sees a rename without one).

## Writes in a widget

- A write of `useEngineAction` joins `ENGINE_WIDGET_ACTIONS`, its confirmation and refresh
  `WRITE_POLICY`, its control `GATING_SITES` (`src/widget-actions.test.ts`).
- A control that is not allowed is hidden, never disabled, since the reader can do nothing about it
  (`src/widgets/action-gating.test.tsx`).
- `useActionFeedback` reports the outcome in a toast that names the object, `ConfirmDialog` asks
  before (`src/widgets/lib/engine-action.test.tsx`).

## Views

- A view renders no `<main>`: `ViewFrame` has the document's one. axe's landmark rules in `test:host`
  see the process, incident and instance views alone, so a new view asserts it in its own test
  (`src/widgets/cockpit-app/app.test.tsx`).
- A paged list hands its rows to the inline fit, which measures them, through `PagedRows` or
  `paged.fit.attachRows`, and its footer `paged.footerLabels`, or the card scrolls
  (`src/inline-fit-wiring.test.ts`). An empty one shows `TableEmptyState`.
- Ids show through `IdCell` or `IdText`, processes and elements through `NamedId`,
  named by ONE reader (`readBpmnNames`; `scripts/bpmn-name-readers.test.mjs` holds its copies
  alike).
- A view's actions are one group in `WidgetHeader` `actions`: deterministic steps, the engine's own
  web app (`OpenInCockpitLink`), then the chat (`HandOffButton`). The bar's facts hold no link and
  no count the tiles below show (`src/widgets/action-group.test.tsx`, where a new view adds a case).
