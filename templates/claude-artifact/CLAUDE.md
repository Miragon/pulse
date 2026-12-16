# CLAUDE.md

Guidance for AI agents working on this page: a Claude artifact on Pulse, a page in claude.ai that
reads a process engine through the viewer's connector to the Pulse MCP server, or a server of the
viewer's own through its connector, and writes nothing. `README.md` is the tour for people; this
file holds the rules the code does not say itself.

## What a copy sets

`src/page.config.ts` holds what a copy sets: `VARIANT`, the page after what it reads (`camunda7`,
the process dashboard of `src/app.tsx`, whose tools read a Camunda 8 cluster too, though a
cluster takes `camunda8` until the dashboard's cost there is measured on a medium cluster
(README.md, "On a Camunda 8 cluster"); `camunda8`, the process screen of `src/screen-app.tsx`,
which reads a Camunda 8 cluster and any other engine; `connector`, the page of
`src/connector-app.tsx`, which charts a read-only tool of a server of your own: "Your own
connector" below); `PAGE_KEY`,
the page's key, on the engine variants the process it shows, which names its recording
(`fixtures/<PAGE_KEY>.json`, which `pnpm record` writes); `CONNECTOR_NAME`, the name the artifact
runtime knows the viewer's connector by (as claude.ai lists it under Customize, Connectors, for
example `Miragon-ai-cloud`), Pulse's on the engine variants and your server's on `connector`,
which the `mcp` declaration names too; and `VARIANT_TOOLS`, every tool each variant calls, whose
list of `VARIANT` is `PAGE_TOOLS`. `VARIANT_SERVER` says whose server each variant reads, Pulse's
or your own. `CONNECTORS` lists every connector the page reads by an id, `page` its own and any
beside it ("A second connector" below), and `MCP_SERVERS`, built from it, is the `mcp`
declaration's servers. Ask for the connector's name when you do not know it, and for the engine
when the page's process could be either: a Camunda 8 cluster takes `camunda8`. The page's title is
in `src/page.html`. The other variants' files stay in a copy, out of its build: `src/page.tsx` is
the variant's page alone (`VARIANT_PAGES` of `vite.config.ts`), and a copy may delete the other
variants' files. `PROCESS_KEY` is `PAGE_KEY`'s name before: a copy that still sets it renames it,
since nothing reads it and `pnpm dev`, `build`, `test`, `record` and `shot` refuse it.

## The artifact runtime

- **Three files.** `pnpm build` writes `dist/index.html`, `dist/app.js` and `dist/pulse-ui.css`.
  Publish the first as the page and the other two as its files, under exactly those names. The
  page has no `<html>`, `<head>` or `<body>`: the publish wraps it in its own skeleton, which
  `index.html` stands in for under `pnpm dev`, on the fixtures, or live with `MCP_URL` set
  (`fixtures/live.tsx`, through the dev server, never the runtime).
- **One classic script.** The artifact runs in a sandboxed frame whose origin is `null`, where a
  module script from the page's own files may fail on CORS: never add `type="module"` and never
  split the bundle (`test/bundle.test.ts`).
- **Content security policy.** Stylesheets and fonts load only from the page's files and Google
  Fonts, and no fetch, XHR or WebSocket reaches any host: everything ships in the three files, and
  the engine comes only through the connector.
- **One door to the runtime.** `src/artifact.tsx` mounts the page with widget-shell's
  `mountClaudeArtifact`, whose caller alone speaks to `window.claude`: never call the runtime from
  the page. Its contract, as a probe verified it, with its date, is in
  `node_modules/@miragon/pulse-widget-shell/src/ui/claude-artifact/claude-tool-caller.ts` (the
  package ships its sources), and widget-shell's README holds the page reads and the codes.
- **Words of a failure.** `mountClaudeArtifact` brings `ARTIFACT_PAGE_HINTS`, which send the
  viewer to claude.ai/customize/connectors for a connector. A page that mounts the sections
  outside claude.ai (widget-shell's `mountApp` with a caller of its own) gets the same words
  without claude.ai's place, `NEUTRAL_PAGE_HINTS`, where it names no `startPage`; one that names a
  start page passes them as its `pageHints`, since that default leads to Pulse's start page. In a
  chat's view a section's read that names a connector fails in its place unless the bundle names
  the view's own server so (`mountViews`' `connector`).
- **Capabilities.** After the first publish, declare `{ "mcp": { "servers": MCP_SERVERS } }`
  from `src/page.config.ts`, on a page of one connector
  `{ "mcp": { "servers": [{ "server": CONNECTOR_NAME, "tools": PAGE_TOOLS }] } }`, with exactly
  each connector's tools: the runtime refuses a call to a tool the declaration leaves out
  (`not_in_manifest`). A declaration is always the full set, so a new tool in `PAGE_TOOLS` or in
  `CONNECTORS` means declaring again, every tool included. Load the `artifact-capabilities` skill
  before you declare where it is available.

## Data

The engine variants read the Pulse MCP server; a page of your own server's data follows "Your own
connector" below in their place.

- **Only model tools of the read-only floor**, which the server serves without OAuth and on every
  toolset. Never a `*_data` feed (app-only, for the server's own views) and never
  `engine_open_cockpit` (a view tool whose answer a host renders). A section that needs another
  tool adds it to its variant's list of `VARIANT_TOOLS` first. Input is strict: a key a tool does
  not know fails the call.
- **At most three calls a load** (`test/app.test.tsx`, `test/screen-app.test.tsx`): a new tool
  takes an old one's place. The server counts with the cockpit's builders, and the process screen
  with the web app's, so the numbers are the process detail's or the web app's process screen's:
  the page never adds them up, averages, pages or derives one from another.
- **A count is a `Count`:** exact, `{ atLeast: n }` where the engine may have removed history
  (before `history.keptFrom`), or `null`, unknown (where `history.recorded` is false). The
  `format*` helpers and the charts show each as it is; never show one as 0. On a Camunda 8 cluster
  `engine_activity_counts` says `null` for a called instance's latest incident and the split of a
  row marked `undivided`, which holds its incidents together, its running a lower bound, as such a
  badge does (below), and for an element's open tasks where a Camunda user task, or an element its
  diagram cannot tell, runs and the cluster lists none, an element's jobs without retries and open
  tasks a lower bound where its `failedJobsAtLeast` and `openTasksAtLeast` say so, and
  `engine_process_stats` for the counts and durations per end event, the median and P90 and the
  history's time to live and `keptFrom`, each named in its `unread`, and for open tasks where a
  Camunda user task runs and the cluster lists none, its open incidents, jobs without retries and
  open tasks a lower bound where `incidentsAtLeast`, `failedJobsAtLeast` and `openTasksAtLeast` say
  so and a bucket `{ atLeast: n }` where the cluster stopped counting. Where the process screen's
  `unread` names `statistics`, its counts per element were not read (`countsPerElementRead`): the
  diagram and the tables by element say so, never an empty table.
- **Incidents are open root incidents.** A call activity's copy counts in the called process
  (`incidentsInCalledInstances`), never in the process's own count; "With incident" reads the
  runtime. A badge marked `undivided` counts an element's incidents together, its own with those
  inside it and in called instances: its own are unknown or a lower bound (`ownIncidentsOf`), its
  line says them together, its running count is a lower bound (`runningCountOf`), never
  `incidents` as its own.
- **Scope.** On the dashboard every number spans every version of the key, and its label says so
  (`COUNT_TERMS`); the diagram is the latest version, its badges every version's counts. An
  instance can reach two end events and counts at both, so an end event's share is of
  `totals.ended`, never of the sum. On the process screen a number is one version's ("v2"), each
  version's in its row, the older versions' together in the screen's notice; the diagram and the
  tables by element are the shown version's, the newest.
- **The screen's form has a version.** The process screen checks `formatVersion` before it reads
  (`FormatVersionError`): a server of another release fails the page loud, never half-read.
- **Never aggregate a rate or a duration across engines:** engines host different processes, so a
  sum or mean measures their mix. Show absolute counts per engine; compare with the process fixed.

| Call (variant)                                 | Arguments                                                        | Sections                                        |
| ---------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------- |
| `engine_process_stats` (camunda7)              | `processDefinitionKey`, `bucket: "day"`, the viewer's `timeZone` | Key figures, per day, end events                |
| `engine_activity_counts` (camunda7)            | `processDefinitionKey`                                           | Bar, diagram badges, incidents, tasks           |
| `engine_get_process_definition_xml` (camunda7) | `processDefinitionId`, the `definitionId` of the counts          | Diagram                                         |
| `engine_get_screen` (camunda8)                 | `screen: "process"`, `processDefinitionKey`                      | Bar, key figures, diagram, by element, versions |
| `engine_get_process_definition_xml` (camunda8) | `processDefinitionId`, the screen's `data.selected.id`           | Bar, diagram, the elements' names               |

`engine_get_screen` also gives the web app's instance list and search, an incident list, a job list
and a task list, on every engine: `screen: "instances"` with its `scope`, one version's `processDefinitionId`, the screen's
`data.selected.id` (none for the whole engine, each row naming its version), `activityId` and
`businessKey` (its cursor `after` stays the model's: a page never pages), `screen: "find"` with its
`text`, an instance's id or exact business key, or `screen: "incidents"`, the newest 50 open root
incidents of one version's `processDefinitionId` or of the whole engine, there beside the processes
that hold them with their counts and sum (`processes`, `totals`; a page shows them, never counts
rows), narrowed by `processInstanceId`, `activityId`, `incidentType`, `incidentTimestampAfter`
and `incidentTimestampBefore` (a filtered page: both `null`), or `screen: "jobs"`, 50 open jobs
of a version, a process, an element (`activityId`), an instance (`processInstanceId`) or the whole
engine, those without retries first (`failedOnly` lists them alone), beside the counts of both
(`counts`, a lower bound named in `atLeast`), or `screen: "tasks"`, the 50 oldest open user
tasks of a version, a process, an element (`activityId`), an instance (`processInstanceId`) or the
whole engine, beside their count (`totals`, a lower bound named in `openTasksAtLeast`) and
`part: true` where the rows may miss some (a cluster counts job-worker user tasks its search cannot
list). A row of a list by business key that another instance called says `called`, and a Camunda 7
list whose history misses running instances names the gap (`historyGap`). A section that shows one
adds the call to its variant's list and reads and its fields to `src/data/recorded-reads.ts`, within
three calls a load.

`src/data/process-dashboard.ts` and `src/data/process-screen.ts` run these reads, typed with the
fields the page reads, and the recorder runs the same reads of the page's variant
(`src/data/page-reads.ts`): record again after you change one (in the Pulse repository also
`templates/fixtures/claude-artifact/assessCreditworthiness.json`, recorded here with
`pnpm record -- --page assessCreditworthiness` against `pnpm play`, and
`templates/fixtures/claude-artifact/pulse-dispatch.json`, recorded with `VARIANT = "camunda8"`
against a Pulse MCP server over `c8:up` (README.md, "On a Camunda 8 cluster"), each then moved
there). A recording names its variant and keeps those fields and nothing else
(`src/data/recorded-reads.ts`, whose type check fails until a field a section starts to read joins
it), and the recorder refuses a tool the server does not mark read-only, a recording of another
variant (`--from`) and a load whose numbers contradict each other (`scripts/settled-load.ts`: an
engine still settling).

**Recording.** `pnpm record` signs in with `MCP_TOKEN` as a bearer token, or with a header of the
server's own as `MCP_HEADER_<NAME>` (`MCP_HEADER_X_API_KEY` sends `x-api-key`), each over https or
to a loopback host only (`scripts/credentials.ts`). A copy commits its recordings, and a recording
keeps the ids, names and numbers the page reads as they came: record against a test engine or a
test tenant, never one that holds a person's data, and ask which one to record against when you
do not know. A credential never goes into a recording or a line the recorder prints: a load whose
answers or tool lists hold one is refused, nothing written, naming each tool and field that holds
it (a value of fewer than 8 characters counts only whole, `scripts/credential-mask.ts`). A
connector beside the page's own signs in by its own variables ("A second connector" below). A
recording also keeps what each server listed of the page's tools (`toolLists`): their schemas cut
to what the check reads, an `enum` or `const` as the server wrote it, and `readOnlyHint`, no title,
description, example or default. `test/fixtures.test.ts` holds every call to those lists through
widget-shell's `recordingFindings`, by key paths and JSON types alone (a key a schema does not
name, a type, an enum; no `$ref`, no bound, no answer's required key). The lists come from the run
that recorded the calls, so a finding there means the recording was edited or is out of step with
them, never that the server changed: `pnpm record -- --check` holds the recording to what its
servers list now, calls no tool and writes nothing, so run it before you trust a recording against
a server that may have changed. A recording made before the lists holds none, and its check shows
as skipped. Never edit a recording by hand; record it again (`--from` an earlier one where no
server is at hand, which keeps its lists).

A read of another connector (an entry of `CONNECTORS` beside the page's own, "A second
connector" below) names it and checks its answer, `reader.call(tool, args, { connector, schema })`:
`schema` is a Standard Schema validator,
a zod schema say (zod is installed already), whose output the call resolves, typed, so the answer
is described once. An answer it refuses fails its section as an unexpected answer that names the
connector, its issues under Details and no Try again: fix the schema, or the read. Where that
answer's `asOf` is no read's time (a report's date), pass `asOf: () => false`, or name the field
that is one, `asOf: (data) => data.readAt`.

## Your own connector

The `connector` variant charts a read-only tool of an MCP server that is not Pulse: its page is
`src/connector-app.tsx`, its sections `src/connector-sections/`, its reads and their schemas
`src/data/connector-reads.ts`, what its recording keeps `src/data/connector-recorded-reads.ts`
and its words `src/connector-messages.ts`. The example is a support desk's tickets per day,
`desk_tickets_per_day`, recorded against the template's stand-in for that server
(`test/support-desk.ts`, `fixtures/first-line.json`): replace the tool, the reads, the sections and
the recording with your server's, and delete the example's.

- **Every tool `readOnlyHint`.** The recorder and the live `pnpm dev` refuse a tool the server
  does not list with `readOnlyHint: true` (`pageToolRefusals`): a page writes nothing. Ask whoever
  runs the server to mark a tool that only reads, never call one that does not. The hint is the
  server's own claim, untrusted under MCP, and nothing here catches a server that lies with it.
  `pnpm record -- --check` says whether the server still lists your page's tools as recorded.
- **A `schema` on every read**, naming the connector:
  `reader.call(tool, args, { connector: CONNECTOR_NAME, schema, asOf })`. Describe each count as
  `z.number().nullable()`, so a field the server renamed fails the section loud as an answer of
  that connector, never a quiet unknown. Two sections that check one call differently take two
  reads with two keys; the call still goes out once.
- **`chartValueOf`, never `Number`.** A chart's points come through `chartPointsOf`, a tile's count
  through `formatCount`: `null` shows as unknown ("—", "count unknown"), never a 0. An empty state
  says nothing happened only where the server sent every day it covers as a known 0 (`isQuiet`),
  and a list the chart needs takes `.min(1)`, so an answer without a day fails loud.
- **A call budget per load and connector:** at most three calls a load to each connector
  (`test/connector-app.test.tsx`), the sections sharing them; a page never pages through a list.
- **No sum or rate across sources.** Show each server's numbers as it sent them: never add up,
  average or rate numbers of two servers, or of Pulse and yours, which count different things.
- **Personal fields only from a test tenant.** A recording keeps ids, names and numbers as they
  came and a copy commits it: record against a test tenant, and name a field of free text a person
  may have written under `text` in the recorded reads, which the recorder replaces unless
  `--keep-text`.
- **The capability block with each server:** one entry of `mcp`'s `servers` for each server the
  page reads, each with exactly its tools: `MCP_SERVERS`, here
  `{ "mcp": { "servers": [{ "server": CONNECTOR_NAME, "tools": PAGE_TOOLS }] } }`.
- **The supported audience:** Team or Enterprise, with the connector added by an Owner, so every
  viewer knows it by the one name `CONNECTOR_NAME` says. What a viewer sees whose connector has
  another name is unknown: say so to whoever publishes the page.
- **Words** follow the voice rules in English; German is optional, a key it lacks shows in English
  (`translatorOf`). The product's glossary, `COUNT_TERMS` and `SITUATION_TONES` are Pulse's words
  for engine data, never for yours, whose counts stay neutral (`test/brand.test.ts`).

## A second connector

A page of any variant reads a connector beside its own where `CONNECTORS` names it: an id in
lower-case letters and digits, words joined by one underscore, with the connector's name as
claude.ai lists it, whose server it is (`"pulse"` or `"own"`) and the tools the page calls there,
each one that server marks read-only.

- **A read names it:** `reader.call(tool, args, { connector: CONNECTORS.crm.name, schema })`, a
  schema on every read as above, and its tool takes a recorded read in
  `src/data/other-recorded-reads.ts`, whatever the variant (`OtherToolName` makes a missing one a
  type error there). The connector's sections sit behind a `PageGate` of their own
  (`connector={CONNECTORS.crm.name}`) beside the page's, which names the page's own connector
  (`connector={CONNECTOR_NAME}`), so a refusal of one connector closes its sections alone.
- **Its own variables:** `pnpm record` and the live `pnpm dev` reach it at `MCP_URL_<ID>`, its id in
  capitals, with `MCP_TOKEN_<ID>` or `MCP_HEADER_<ID>__<NAME>` (`MCP_HEADER_CRM__X_API_KEY`), under
  the page's own rules: https or loopback only, each credential sent to its own server alone and
  masked in every line and recording, a tool the server does not mark read-only refused
  (`scripts/connectors.ts`). Ask for the address and a test tenant of each connector.
- **A recording per connector:** each call is kept under its connector's name and replayed so;
  `?fail=crm/needs_reauth` fails that connector alone in `pnpm dev`. Never join two recordings:
  record the whole page again. The tests that run the recorder start a stand-in of each connector
  (`test/other-connectors.ts`), so a page over several passes `pnpm test` as a page of one does.
- **Budget and numbers:** at most three calls a load to each connector, and never a sum, mean or
  rate across connectors.

## The look

- **pulse-ui only.** Compose from `@miragon/pulse-ui` and its entries `./bpmn`, `./format`,
  `./tones` and `./glossary`. No stylesheet of the page's own and no class `pulse-ui.css` lacks:
  it holds the kit's classes and the layout utilities its README lists, and any other class renders
  nothing (`test/brand.test.ts`, which runs the kit's brand gates over `src/`). Light and dark
  follow the viewer's `data-theme`, else the OS, through that stylesheet alone.
- **Sections.** Each reads through widget-shell's `useSectionRead` and renders through
  `SectionState` in a `Panel`, behind the `PageGate` of its connector, so one failing section
  never blanks the page: copy one of `src/sections/` (the process screen's
  `src/screen-sections/`, the `connector` page's `src/connector-sections/`) for a new one. Pass
  `state={section.state}` whole and derive what the content shows inside its children: content
  that throws on an answer then fails its section alone as an answer the page did not expect, the
  thrown text under Details and no Try again, until the page's Refresh brings an answer it shows;
  never catch it in the section yourself. Its key names everything its read
  depends on besides the reader (`["stats", processKey]`): sections with one key share one read,
  so two different reads never share a key.
- **Dates, durations, numbers and ids** only through the `format*` helpers and `shortId`, never
  `toFixed`, `toLocaleString` or a hand-built `Intl` formatter: the helpers follow the viewer's
  locale and the zone `mountClaudeArtifact` sets, and write a `Count` as it is. A relative time
  counts from `usePageReads().now()`, the page's clock (the recording's on the fixtures).
- **A status is a tone from `SITUATION_TONES`, never a colour:** running is `info`, never green;
  open incidents and jobs without retries `danger`. A state in a cell is a `StateLabel`. An
  alarm of your page's own (a late shipment, a breached SLA) is `alarm: { tone, label }`,
  `danger` or `warning` in your words, on a `CountFigure` or `CountBadge`, as a state an
  `AlarmLabel`, never green and never a tint.
- **Numbers stay neutral.** Tiles carry no tint; an alarming count is a `CountFigure` with its
  `situation` and `label`, or its `alarm`. Charts draw at most two series on the blue ramp, red
  only for incidents or your page's one alarm (`kind: "alarm"`, never beside incidents), never
  green (`rampSeriesFindings` checks a series list built from data).
- **A chart's data** comes from rows through `chartPointsOf`, each value through `chartValueOf`,
  never `Number`, which reads an unknown count as 0; its skeleton holds `chartSkeletonHeight` of
  the series the chart takes.
- **The system font.** The page renders in the viewer's system font. Geist is an opt-in
  (README.md, "Geist") that sends every viewer's IP address to Google: add it only when whoever
  publishes the page asks for it.
- **Words** in English and German after `navigator.language`: on the engine variants the same
  keys in both catalogs of `src/messages.ts`, the product's terms from `PRODUCT_GLOSSARY`; on
  `connector` the voice rules alone ("Your own connector"). The brand test holds each catalog to
  its rules. German says du, AI and „CIB seven“; neither language uses a dash as a connector;
  English is sentence case.

The components, their props and how a dashboard page composes them: pulse-ui's README,
`node_modules/@miragon/pulse-ui/README.md` (its sections "A dashboard page", "Charts" and "The BPMN
diagram"), typed in `node_modules/@miragon/pulse-ui/dist/index.d.ts` and each entry's
`dist/<entry>/index.d.ts`. Both are the version this copy pins, and `pnpm typecheck` is the gate.
A search from the copy's root skips pnpm's symlink: search `node_modules/@miragon/pulse-ui/`.

## Checklist

1. Set the values of `src/page.config.ts`, then `pnpm record` against the page's MCP server with a
   test engine or tenant ("Recording" above: a recording keeps the ids, names and numbers the page
   reads as they came, an incident's message only with `--keep-text`, which it then says as
   `keepText`) and delete the examples' recordings, `fixtures/miraveloLeasing.json`,
   `fixtures/pulse-order.json` and `fixtures/first-line.json`.
2. Edit the sections of the variant (`src/sections/`, `src/screen-sections/`,
   `src/connector-sections/`) on `pnpm dev`, and
   see them live before the publish with
   `MCP_URL` set (`MCP_URL=http://localhost:8400/mcp pnpm dev`: the dev server calls that server
   for the tools of `PAGE_TOOLS` alone, and its token never reaches the page).
3. `pnpm shot` and `pnpm shot -- --locale de`, which fail on a page that scrolls sideways, then
   look at every screenshot in `shots/`: clipping, collisions, contrast and a failure where data
   belongs.
4. `pnpm build`, `pnpm typecheck` and `pnpm test` pass; commit `pnpm-lock.yaml` with the rest.
5. Publish `dist/index.html` with `dist/app.js` and `dist/pulse-ui.css`, then declare `mcp` from
   `src/page.config.ts` (`MCP_SERVERS`, one server per connector).
6. Open it in claude.ai, allow the access when claude.ai asks, and hold its numbers to the
   cockpit's process detail (`engine_open_cockpit` in the chat), the process screen's to the web
   app's process screen (or `engine_get_screen` in the chat), a page of your own server's to what
   the tool answers in the chat.
