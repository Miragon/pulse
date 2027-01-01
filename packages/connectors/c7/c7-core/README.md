# @miragon/pulse-c7-core

[![npm](https://img.shields.io/npm/v/@miragon/pulse-c7-core)](https://www.npmjs.com/package/@miragon/pulse-c7-core)
[![CI](https://github.com/Miragon/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Miragon/pulse)](LICENSE)

The workflow rules of the Camunda 7 REST dialect family c7 (Operaton, CIB seven, Camunda 7) for
your own tool: where a process instance waits and why, how an engine is doing, what retry and
advance would send, the route of every operation of the REST API, and the REST details every
caller of this API needs. Below 1.0: pin the exact version and update all `@miragon/pulse-*`
packages together.

It runs on an engine port you implement over any HTTP client and returns data, so an MCP tool, a
CLI command and an editor panel answer the same question by the same rules.

## Install

```sh
npm install @miragon/pulse-c7-core
```

It has no peers. Its one runtime dependency is
[`@miragon/pulse-engine-core`](https://www.npmjs.com/package/@miragon/pulse-engine-core), the
engine family's core and the contract every engine dialect implements, whose root-cause rule
(`RootCauses`), incident cause (`IncidentCauses`) and live verdict (`Verdicts`) it applies and
whose `ProcessRuntime` reads its `./runtime` entry answers.

## Minimal example

Wrap your client in an `EngineTransport`, turn it into a port, and run a workflow on it:

```ts
import {
  createEnginePort,
  type EngineTransport,
  failureOf,
  inspectInstance,
} from "@miragon/pulse-c7-core"

// Your client's answer of one request, read right after it arrived.
type Answer = { readonly body?: unknown; readonly text?: string }

const transport: EngineTransport<Answer> = {
  send: (operationId, input) => yourClient.send(operationId, input),
  json: (answer) => answer.body,
  text: (answer) => answer.text,
  // The status and what the body states: { type, message, code } of the engine's exception.
  failure: (error) =>
    error instanceof YourHttpError ? failureOf(error.status, error.problem) : undefined,
}
const port = createEnginePort(transport)
const view = await inspectInstance(
  port,
  { businessKey: "B-1", latest: true },
  { variables: true, history: false, stacktrace: false },
)
```

`send` sends one operation by its REST operation id; `json`, `text` and `failure` read its answer
and an engine failure. Your `failure` reading must carry the engine's exception type, as
`failureOf(status, problem)` does: without it a missing instance fails instead of reading as
missing.

## What it provides

- **Port:** `createEnginePort(transport)` adds the shared read rules: pages of 500, a missing
  resource as undefined, blank texts as undefined. `isMissing(failure)` is the one
  missing-resource rule (an engine 404 whose exception type is neither `NotFoundException` nor
  `QueryParamException`), so a wrong REST root fails loud instead of reading as "none";
  `isUnknownEndpoint(failure)` tells a 404 that is no engine answer, for a hint to check the REST
  root. `isOutcomeUnknown(failure)` tells a write's 500 that names no exception and any status above
  it (a proxy's 502 or 504), whose write may have been applied: report it so, and read the state
  before you send it again.
- **Inspect:** `inspectInstance(port, selection, options)` selects an instance by id, by business
  key or by key with `latest`, and loads its wait states with their ids, root-cause incidents,
  called instances, optionally variables, the history timeline (read whole, by POST in
  `INSTANCE_HISTORY_ORDER`) and stacktraces (cut after `MAX_STACKTRACE_LINES` lines).
- **Status:** `readStatus({ port, now }, options)` triages one engine: findings with severity, the
  overall status, definitions and incident groups with their root cause, both per process (a key in
  one tenant, its version's, which each names as `tenantId` where it has one, so a key in two
  tenants is two rows and the same failure in both two groups, as the overview's definitions table
  counts; owner decision 2026-11-28; a group's finding names its tenant and its step carries it, an
  incidents list and a retry narrowed to it, a retry of a group without one to the key's versions
  without a tenant, `withoutTenantId`, where the key has one in a tenant), topics, jobs and batches
  (the running ones and those with failed jobs counted, `/batch/statistics/count`, a count it
  cannot read failing as the reason `unexpected-answer`; the first 100 with failed jobs listed for
  their findings, cut only when that page is full and the engine counts more), every cut named in
  `truncated`. `engineVerdict` (engine-core's `Verdicts.of`) judges an engine `ok`, `warning` or
  `critical` by thresholds you pass, over its open root incidents: `rootIncidentCounts` takes the processes' from the statistics
  with `rootIncidents=true` and, of the open incidents read (`{ items, truncated }`), those outside
  any process and the largest cause over root incidents alone, so a chain of calls one failure stops
  counts it once. Those outside any process (a batch's or the history cleanup's failed job, which no
  statistics row counts) it also returns apart, `outsideAnyProcess` (`{ count, atLeast }`, a lower
  bound where the read was cut), the one value engine_status, the CLI's status, the chat and the web
  app show apart, never summed into the processes' count; the editors' webview follows once
  engine-core has the read (`readStatus` names the basis `rootIncidentsTotal` beside
  `incidentsTotal`, every open incident, and for the whole engine its part `outsideAnyProcess`);
  `messageSignature` (the incident mask, engine-core's `IncidentCauses.signature`) and
  `causeKeyOf` (one cause, `IncidentCauses.of` over an incident's activity, type and message,
  `(unknown)` and `unknown` where it names none) group incidents alike everywhere. The triage reads the newest 2,000 open incidents of its scope, a copy in a calling
  instance too (`propagated`), in pages of `TiedPages` walked by their cursors
  (`packages/connectors/c7/c7-core/src/status-incidents.ts`, which also holds the incidents' order
  and tie rule the incident pages below read by): newest first, then by id, every run of up to 500
  incidents raised at one instant read whole within one request, no request for more than 500 rows.
  A page takes all the cap leaves, in windows of 500 rows, each from the last run of the one before:
  five requests for 2,001 incidents and more where those runs hold 499 rows or fewer in all, as on
  the engines measured (up to 6 incidents in one millisecond), at most 10 a page. Every request
  after the first is bounded by `incidentTimestampBefore` a millisecond after the first answer's
  newest incident (strictly before, on both engines), so incidents raised during the walk shift none
  of its offsets, and an incident the walk already holds is never listed again, so each counts once,
  a longer run's too (which keeps the engine's order at plain offsets, as the incident pages below
  say, and may miss some where the database orders it anew). An answer with more rows than it asked
  for (an engine that ignores the paging) ends the walk with that list, as `port.list` does.
- **Definition statistics:** `readDefinitionStatistics(port, { failedJobs })` is the one read of
  `/process-definition/statistics` with `rootIncidents=true` (each version's failed jobs on
  request), `definitionStatisticsOf(answer)` its one parse and `statisticsByKey(rows, type?)` its
  one fold per process key: the latest version by its version number (the first listed of equal
  ones), the sums over every version, the open root incidents per type (of one type where one is
  named) and the versions that hold one. The runtime's `DefinitionReader` and the MCP server's
  overview, incidents dashboard and process incidents take a key's numbers from it, so a key counts
  the same on every surface. An answer it cannot read
  fails (`RuntimeError("unexpectedResponse")`, in the status triage the reason
  `unexpected-answer`), never as a row left out or put under a guessed key. A key sums over the
  versions of every tenant; `statisticsByProcess(rows, type?)` is the same fold per process, a key
  in one tenant (each row's `tenantId`, null for none, never `""`), its latest version its own
  tenant's, which the runtime's `DefinitionReader` and the status triage's definitions read, so
  another tenant's newer version is never a process's latest (F17).
- **With incident:** one reading of "an instance with an incident" for every caller: an open
  incident the runtime holds now, which every history level answers alike (`WITH_INCIDENT`, the
  runtime's process-instance filter, and `withIncidentBody(flag)`, its typed form for a search
  body or the SDK's typed query, which never sends a false flag the engine would ignore).
  `instancesWithIncident(port, scope)` lists the instances of a version, a process or a business
  key with one, at most `LISTED_WITH_INCIDENT_MOST` (5,000 in ten requests of 500, owner decision
  2026-11-28), and says when it `stopped` there; `countWithIncident` counts them,
  `withIncidentAmong(port, ids)` flags listed instances and `withIncidentByVersion` (over listed
  rows `withIncidentOfListed`) counts per version; the runtime's `InstanceSearch` pages the
  history's rows of the listed instances, newest first, each page past the listing's stop a part
  (`part` of the contract's `Page`), and counts them exactly in one runtime count where the
  runtime knows the whole filter; a count read from the listing says where the stop bounds it
  (`atLeast`): at an element, by a variable or in a time window the history's count of those
  listed, without incident (the scope's runtime count asked first, nothing listed where it finds
  none or more than 5,000) the history's count less that runtime count; instances a filter names it flags by their
  ids, exact past the stop; no request to the history carries more than 500 ids. The runtime's process list and a process's version list count "with incident" per
  version of what they show, the whole engine's or the process's own (`withIncidentPerVersion` of
  the runtime entry): from one page of 500 of those instances while it holds them all; past a full
  page, one count of them picks the path that sends fewer requests, the listing read on from where
  the page ended to its end, or one count per version that runs an instance, eight at a time,
  since a version without running instances holds none with an incident (the listing where both
  send as many). So beside the statistics and the first page a list sends the one count and the
  fewer of the pages left and the running versions; every number is a listing read to its end or
  a count, never a capped page, and the count only picks the path, so incidents raised or resolved
  since leave the numbers to the path's own reads.
  The history's incident filters find nothing below history level FULL, which
  writes no incident to the history: `unrecordedIncidents(port)` tells that from a true "none"
  before a history query by incident answers.
- **Instance search:** `searchedInstances(filters, term)` builds the bodies of the runtime's
  process-instance query (POST, and its count) for a search box, a business key fragment OR a whole
  instance id, beside the scope and the true-only flags. The engine drops `withIncident` beside the
  OR query (`orQueries`) such a search needs in one body, and answers every match (Operaton 2.1.5,
  CIB seven 2.2.0 and 3.0.0), while no incident field beside it reads every open incident; so with
  the flag the search goes out as two top-level halves, the business key and the id, which names at
  most one instance. `countSearchedInstances` counts the halves less their overlap, never below 0
  (three requests, each in its own transaction), and `pageSearchedInstances` pages the business key
  half with the id half's instance where the engine sorts it, both over the caller's
  `InstanceBodyReads`; every other search stays one OR body. No caller joins the flag and an OR
  query itself.
- **Plans:** the pure parts of retry (`planRetry`, `retriesWrite`), advance (`chooseWait`,
  `advanceSteps`) and wait (`parseCondition`, `decide`, `poll`).
- **Migration planning:** `definitionsAtVersion`, `proposeMigrationPlan`, `checkMigrationPlan`,
  `migrationInstructions`, the one home of a migration plan's requests and bodies.
  `definitionsAtVersion(port, key, version)` reads the definitions of a process at a version
  number, or at its latest version (`"latest"`), every tenant's, at most 10, `more` when there are
  more; `definitionsAtVersionRequest` is the request it sends, for a preview.
  `proposeMigrationPlan(port, source, target)` lets the engine generate its plan between two
  definitions and keeps the instructions of one source and one target activity, counting the
  others in `leftOut`; `checkMigrationPlan(port, plan)` has the engine validate a plan, each
  problem with its mapping where it names one. Both are `POST`s that only read and change no event
  trigger, and `migrationInstructions(mappings)` is the instructions they and a migration send (one
  activity a side, `updateEventTrigger: false`). An answer these rules cannot read fails as the
  `WorkflowError` reason `unexpected-answer` (the operation id and what is wrong in the answer,
  `instructions is not a list`), so a caller words it as it words every reason and never as its
  own bug; the contract's `MigrationReader` reads through the same rules and fails such an answer
  as `RuntimeError("unexpectedResponse")`, as every read of `./runtime` does.
- **Routes:** the route of each operation of the REST API: method, path template, effect (`read`,
  `write`, `delete`, `bulk`), whether a named engine (`/engine/{name}`) serves it and the media
  types of its answers. `CORE_ROUTES` holds what this package sends, reads only (a plan's writes
  are yours to send); `@miragon/pulse-c7-core/routes` exports `ROUTES`, all 399, as an entry of
  its own, so a bundle that needs only the core's carries no more. `routeOf(routes, method, path)`
  finds a request's route (a literal segment wins over a placeholder from the left:
  `GET /process-instance/count` is no instance id; it reads a table once, on its first request),
  `intentOf(route, method)` says whether it only reads (a `POST` query or evaluation does; a
  request no route knows reads only as `GET` or `HEAD`), and `routedTransport(routes, wire)` is
  an `EngineTransport` that sends each operation as its route over your `RoutedWire` (refusing one
  the table lacks or the wrong number of path values before anything is sent).
  `failureOf(status, problem)` is the engine failure of an error answer: the status and the
  exception type, message and code its body states (`problemOf` of `@miragon/pulse-http` reads
  them).
- **Runtime:** `@miragon/pulse-c7-core/runtime`, an entry of its own, holds the reads of
  engine-core's `ProcessRuntime` over your port, for a surface that implements that contract:
  `C7Runtime.over(port, { failureOf })` answers every one of them (it refuses no variable
  condition); a failure c7-core words itself is a `RuntimeError` and passes as it is, every other
  error, your wire's, becomes the `RuntimeError` your `failureOf` words. Where your surface keeps
  the diagrams it read, hand that read in as `diagramXml` (a version's XML, undefined for a version
  the engine does not know): every read of a diagram goes through it (`getDiagramXml`, the calls of a
  version, the call activities of its element statistics; the MCP server's one XML cache), else over
  your port. It asks one reader per
  question: `EngineReader` (the product and version telemetry names, else the REST API's version),
  `DefinitionReader` (every process, a key in one tenant, by its latest version, a key's process
  without a tenant before its tenants', its versions in its tenant newest first, each with its
  running instances, those "with incident" and its open root incidents, from the one statistics
  read and its fold per process, "with incident" per version as the bullet above says, the same
  requests as on an engine without tenants; with
  `withIncidentCounting` of `C7RuntimeOptions` a list reads pages of fewer of those instances and
  takes the path it is told past a full one, with which the C7 adapter's engine suite runs the
  definition laws once more per path in pages of one; a version's BPMN XML), `ElementStatisticsReader` (per
  element of a version the waiting tokens, the incidents raised there and those of called
  instances: the statistics with every incident at an element, root incidents wherever no copy can
  lie, and the incidents at the version's call activities that hold one read whole, sorted by id,
  to tell the root incidents from the copies Camunda 7 keeps there; the call activities from the
  version's diagram, kept per reader; every incident of the version where they cannot be told or
  one read takes fewer requests and less than a page of rows beyond theirs; each count on an
  element of the diagram, as Camunda 8 reports it: a multi-instance body's token, failed jobs and
  incidents, which Camunda 7 counts apart, only while its own token waits there, on the activity
  it repeats), `CalledProcessReader` (each call activity of a version with the version its binding
  starts in the tenant it resolves in, as the engine resolves it: the tenant its
  `calledElementTenantId` names, else the caller's, which the caller names as the contract's
  `CallingVersion`, a caller without one calling a process without one, a `deployment` binding the
  version of the caller's deployment; a tenant only an expression decides leaves the call out:
  after the diagram, every version of the called processes by their keys, and the caller's own by
  its id where a call is bound to its deployment, never the statistics of the whole engine),
  `InstanceSearch` (the history's instances newest first, paged by offset behind the
  contract's cursor, each flagged with "with incident", its version in the version's tenant, never
  the instance's (a shared definition, none, runs instances a tenant id provider gave a tenant):
  the definition rows of a page's versions by their ids, read only where a row names a tenant,
  as the instance detail's called instances and an ended instance's version, and their count; a
  variable condition's
  value as the engine reads it, every integer beyond 2^53 in it digit for digit; without an
  incident it counts the history's instances minus those of them the runtime holds an open incident
  for, the history's count of the runtime's ids, so the count is what the search lists and never
  below 0; at history level NONE, whose history holds no instance, it finds none and counts 0, the
  runtime's count with an incident where the runtime knows the filter whole; with an incident it
  reads at most the 5,000 instances the runtime lists, its pages past that a part and each count
  read from them a lower bound (the **With incident** rules above); an id list longer
  than 500 goes to the history in chunks of 500, each id once, its count the sum of theirs, its
  page the merge of each chunk's rows up to the page's end, newest first and then by id, so a page
  takes one request per chunk; `historyIdChunk` of `C7RuntimeOptions` sets a smaller chunk, with
  which the C7 adapter's engine suite runs the instance laws once more and pages six ids by one,
  three per request: the first page of one asks each chunk for two of its three rows, as a page of
  50 asks a chunk of 500 for 51; beyond the contract, `findRunning(text, most)` (`RunningFinder`)
  reads the runtime's running instances with the text as their id or exact business key, up to
  `most` by the key in the runtime's order with whether more have it (`cut`), each with its version,
  "with incident" and, where it is no root, its caller, for the web app's search on an engine whose
  history misses running instances; no instance list reads it, and it finds no ended instance),
  `VariableNameReader` (the variable names of a version's newest 50 instances),
  `InstanceDetailReader` (an instance's detail: `loadInstance`'s rounds without history and its path
  from the history, read whole in `INSTANCE_HISTORY_ORDER`, in parallel with its typed variables
  of every scope, which the inspection's
  variable map stands in for when they cannot be read, then the version of each called instance one
  of its root incidents was raised in, as the runtime lists it while that instance runs and else from
  the history, which holds no instance at history level NONE or after its cleanup; its wait states
  and root incidents at the element of the diagram, a multi-instance body's at the activity it
  repeats, a user task's wait named by its task's id, creation and priority from the task rows the
  rounds read (`inspectedTasksOf`), an async continuation's and a timer's by its job, with no
  request more; each variable with its engine type and
  the kind that type names, on the inspection's map as on the typed rows, since the inspection
  hands the detail the map as the engine answered it (`InspectView.variableMap`), and each value as
  `JSON.stringify` writes it but a whole number (`Short`, `Integer`, `Long`), which keeps its
  digits whether the wire read it as raw JSON, a BigInt or a string of its digits; beyond the
  contract, `getInstanceDetailWithCauses` gives the same detail with each root
  incident's cause as the cockpit's cause view takes it, `causeKeyOf` over the incident as the
  engine names it, a body's by its own id), `InstanceVariableReader` (an instance's own variables,
  `getInstanceVariables`: while it runs the runtime's map of its process scope, raw, with a name
  that one of it alone, beside the runtime's instance, since the map answers any execution's id and
  the instance GET a process instance's alone; once it ended, or where it ends meanwhile, the
  history's rows of that scope, by the name where one is asked, beside the history's record of the
  instance, which tells an ended instance from an unknown one, and where those rows hold none the
  history's first variable row, so an engine at history level ACTIVITY, whose history keeps no
  variable, fails as `unsupported` rather than answer none; every value whole, since the engine cuts
  none, made as the detail makes its variables; none for an instance neither knows, and none
  without a request for an id no engine assigns), `IncidentSearch` (the root incidents newest first, then by
  id, across pages too, since up to 500 incident rows raised at one instant are read whole, copies
  and the other rows it drops counted, with the version each was raised in (read by the ids of the
  versions a window's incidents name, each once per search, never the statistics of the whole
  engine), the element of the diagram, a multi-instance body's incident on its activity, and the
  job or external task
  `incidentRecovery` names; an incident outside any process, a failed job of a batch or of the
  history cleanup, which names no element and no instance, is none of them and never fails the
  search; a filter's tenant asks for one tenant's incidents, `tenantIdIn`, and since `GET
/incident` takes no `withoutTenantId`, those of no tenant are the rows whose version names none,
  the others dropped as a copy is; the instance search asks the runtime and the history by
  `tenantIdIn` or `withoutTenantId`, a filter without a tenant sending neither),
  `IncidentDetailsReader` (the stack trace or error details `CAUSE_OPERATIONS` names, else the
  incident's message, with the root cause by engine-core's `RootCauses`), `BulkOperationReader` (a
  batch that cancels or migrates instances from its statistics while the runtime holds it, else from
  the history, counted in items; the failures of a running one from its jobs without retries, at
  most 100, each reason on one line and cut to 300 characters, with the instance it names) and
  `MigrationReader` (the plan the engine generates between two versions and its check of one, over
  the migration planning rules: `POST`s that change no event trigger; a mapping is one source and
  one target activity). A
  by-id read of something the engine does not know answers undefined (an engine 404 that names it,
  or a 500 `NullValueException`, as `inspect` reads an instance that ended); a list is read page by
  page until a shorter page, and an answer that is no list fails. A page of the instances without an
  incident and a page of incidents drop rows of the engine's answer (an instance the runtime flags;
  an incident copied up from a called instance, without its element or instance or of a version the
  engine does not list), so they fill: after the page and one row more they read further windows from where the
  last one ended, each twice the last up to 500 rows, at most 10 windows in all, the first included,
  while they keep fewer rows than that. Up to that bound a page holds its limit while more follow,
  and its cursor is the engine offset of the next kept row, so a dropped row is not read again;
  after the tenth window it is the first row not read, so a page where nearly every row drops (deep
  call chains, a backlog mostly with incidents) may be short, even empty, but no kept row is
  skipped. The instances without an incident ask the flags of every running row of each window (an
  ended instance holds no open incident; at limit 50 one request more, for the 51st), and their cut
  is in the engine's order. `GET /incident` sorts by the time alone, so a page of incidents reads
  every run of up to 500 raised in the same millisecond whole and orders it by id (`TiedPages`,
  `packages/connectors/c7/c7-core/src/tied-pages.ts`): its first window holds the page and two rows
  more, a full window's last run is read again at the next one's start, and its cursor names where a
  run starts and how many of its incidents came before (`<offset>.<skip>`). A run counts every
  incident row the filter matches at that instant, the copies in calling instances and the other
  rows the search drops included, not the root incidents alone. No request asks for more than 500
  rows: a run that fills a window of 500 is told from a longer one by the one row after it, so a run
  of exactly 500 is still read whole. That row counts as one of the 10 windows, so a page asks
  `GET /incident` at most 10 times; where none is left for it, the page ends before that run and the
  next page reads it again. A run of more than 500 is never read whole: its incidents keep the
  engine's order at plain offsets, as the instances do, a cursor into it says so (`<offset>~`), and
  the next page reads on from there with the page and two rows more. A page that stops at the bound
  of 10 requests inside such a run ends at a bare offset instead, and the next page reads the rest
  of the run from there as a run of its own: a rest of more than 500 rows it tells by the one row
  after a window of 500 and pages at plain offsets, a rest of 500 rows or fewer it reads whole and
  orders by id. Where the database orders such a run anew between two requests, its incidents may
  repeat and about as many be missed, even within one page, up to most of the run; the incidents
  raised before or after it never. A type of the filter is `incidentType`, asked as it is. An
  element of the filter (`elementId`) is the diagram's: the search asks for the incidents at the
  element and at its multi-instance body, which Camunda 7 lists under an id of its own, each list
  paged by `TiedPages` from a place of its own and the two merged newest first and then by id
  (`ElementLists`), a copy a call activity holds no item. Its cursor names where each list goes on,
  `<element>,<body>`, a cursor of `TiedPages` or `-` past the list's end, so each incident of
  either list comes once, across pages too, with the bound above; a page ends before the incidents
  of a list whose page stopped at its 10 requests, short or even empty, and the next page reads on
  there. `TiedPages` hands each item of a page the cursor of a page that starts with it
  (`cursoredPageOf`), which the merge goes on from. `countIncidents` walks the search, 500 a page
  with each version read once for the walk, since `GET /incident/count` counts the copies too, and
  stops after 10 pages, a lower bound (`atLeast`); `getIncident` reads `GET /incident/{id}` and
  makes it the incident the search lists, none for a copy, one outside any process or one the
  runtime no longer holds (resolved). Beyond the contract, `searchIncidentsWithRows` answers the
  page of `searchIncidents` from the same reads with each incident's row as the engine answers it
  (`IncidentWithRow`: its timestamp as the engine wrote it, a body's own id, the configuration its
  recovery names), for the MCP server's page of an activity's incidents; given the versions of one
  process (`definitionIds`, a key in one tenant whose key holds others), it reads those alone, each
  by its id as the filter's version, so the engine reads no other tenant's incidents, the versions'
  lists merged and its cursor `<id>=<places>` per version joined by `;`, the versions read 50 to
  a request, usually once per page (all the searched versions once a row names one).
  `searchJobs(filter, page)` and `countJobs(filter)` (`JobSearch`) answer the contract's jobs
  (`JobFilter`, `JobSummary` with its `JobId`, `JobCount`): the job executor's jobs,
  asynchronous continuations and timers, no external task, those without retries apart (`withoutRetries`, the engine's
  `noRetriesLeft`): `POST /job` sorted by retries and then by id, the order of the MCP server's
  jobs panel, which is total, so pages go by offset, and `GET /job/count`. A job names the element
  it failed at (`failedActivityId`), the only one its row names, so a job that never failed names
  none; an element of the filter finds every job at it, by the activity of the job's definition
  (`activityId`), and at its multi-instance body, two lists merged as the incidents' are, its
  count their sum. A tenant asks for one tenant's runs (`tenantIdIn` or `withoutTenantId`), and
  each page reads the versions its jobs run by their ids. Camunda 7 has no filter that leaves out
  the jobs outside any process instance (a batch's, the history cleanup's, a timer start event's, a
  signal start event's an asynchronous throw left): a read that names no process, version, element
  or instance holds them, each naming no instance, version or element, and a read that names one
  leaves them out, its pages dropping them and filling from further windows, and its count too. An
  instance's count is the engine's, exact. An element's is the engine's less its timer start
  event's jobs, exact: the element filter finds a job by its definition's activity, and a signal
  start event's job has no definition. A process's or a version's count adds its timers, the
  engine's count less the timer start events' jobs (found by their job definitions,
  `timer-start-event`, and read at each one's element), to its message jobs, walked by id 500 a
  request and those in an instance counted, a lower bound past 5,000 (`atLeast`): the engine
  counts a signal start event's job in its process and version, and no narrower count finds it.
  So a process's count leaves out a failed timer start event's job, which the definition
  statistics' `failedJobs` count. `searchOpenTasks(filter, page)` and `countOpenTasks(filter)`
  (`TaskReader`) answer the contract's open user tasks (`TaskFilter`, `OpenTask` with its `TaskId`,
  `TaskCount`), active and suspended: `POST /task` sorted by creation and then by id, so
  tasks created in the same millisecond keep one order and pages go by offset, and
  `GET /task/count`. A task names its element by its definition key (`taskDefinitionKey`), and the
  task's name as the element's; a process, a version, an instance, an element and a tenant
  (`tenantIdIn` or `withoutTenantId`) narrow the read, and each page reads the versions its tasks
  run by their ids. A standalone or a case task, outside any process instance, is in every read
  that names no process, version, element or instance, a tenant's alone included, naming no
  instance, version or element. A process, a version or an
  instance leaves such tasks out by the engine's own filter, so its count is the engine's; an
  element alone finds a case task of the same key too, so its pages drop it and fill from further
  windows, and its count walks the element's tasks by id, 500 a request, those in an instance
  counted, a lower bound past 5,000 (`atLeast`). The readers
  stay inside the entry; beside `C7Runtime` it exports the reads a surface's commands check
  before they write:
  `findActivityTree` (the activity instance tree of a running instance, its scopes and transition
  instances, a move's token among them; none for an instance that does not run or an id no engine
  assigns, without a request), `readHistoricInstances` (the history's instances a query finds, newest
  first, so a migration submits only those that still run), `readBatchStatistics` and
  `findHistoricBatch` (a batch while the runtime holds it, else from the history, for a Stop). The
  history's instance query, the variable names, the jobs' and the open tasks' queries and the
  migration plan and its check are `POST`s that only read: your transport sends a route by its method, the body as JSON. A time window of
  the contract, from its after bound inclusive up to its before bound exclusive, reaches the
  history's instance query (`startedAfter` to `finishedBefore`, which the engine holds inclusive)
  with its before bound a millisecond early and `GET /incident` (`incidentTimestampAfter`,
  `incidentTimestampBefore`, held exclusive) with its after bound a millisecond early, the engine
  recording its times to the millisecond; a count with incident in a window counts the history's
  rows of the runtime's ids, since the runtime's own count knows no window, so past the 5,000 the
  runtime lists of a scope it is a lower bound, as is a count without incident in a window there:
  the history's count less the runtime's count of the whole scope, which may say no more than
  `≥ 0`.
  `JsonView` reads an engine answer with checks: `JsonView.of(answer, "incident")` is the object,
  `requiredString("id")`, `optionalNumber("version")`, `optionalList("children")` and the like read
  its values as the engine documents them, and an answer of another shape fails as
  `RuntimeError("unexpectedResponse")` in words that name what was wrong (`id is missing`,
  `incidents[1] is not an object`); an integer the caller kept as raw JSON (`JSON.rawJSON`, beyond
  2^53) is a value, never an object. `isEngineId(value)` is the one id rule of the family (a letter,
  digit or underscore, then word characters, dots, colons and hyphens), so an id that would change a
  path or a query is refused before a request leaves; a read of the entry fails one as
  `RuntimeError("misconfigured")` or reads it as none. A key or a version's id of the incident
  search holds a BPMN id, whose letters, digits and marks may be of any script (`antrag_prüfen`),
  which its rule admits beside them. `isOffsetCursor(cursor)` is the rule of the
  instance search's cursor, the offset of a row, which a surface checks a cursor a caller typed by
  before it reads: the search fails any other with a `RangeError` only once it asks for its window.
  `isIncidentCursor(cursor, filter)` is the incident search's, a row's offset with its place within
  the incidents raised at once, and of a filter with an element the places of the element's list
  and of its multi-instance body's, which that search fails as a `RangeError` before it reads, and
  `isJobCursor(cursor)` the job search's without an element, a row's place in its order without
  ties, which it fails alike.
- **Counts that read rows:** a total is the engine's own count or its statistics, never a capped
  page or scan. The exceptions, each with its reason and its test:
  - `ElementStatisticsReader` reads the incidents at a version's call activities whole, since the
    statistics count the copies there too, so its counts stay exact
    (`packages/connectors/c7/c7-core/src/runtime/element-statistics-reader.law.test.ts`);
  - `countIncidents` walks the search, since `GET /incident/count` counts the copies too: a lower
    bound past 10 pages of 500
    (`packages/connectors/c7/c7-core/src/runtime/incident-reads.test.ts`);
  - `countJobs` of a process or a version walks its message jobs, since the engine counts a signal
    start event's job, outside any instance, among them: a lower bound past 5,000
    (`packages/connectors/c7/c7-core/src/runtime/job-search.count.test.ts`);
  - `countOpenTasks` of an element alone walks its tasks, since the engine counts a case task of the
    same key among them: a lower bound past 5,000
    (`packages/connectors/c7/c7-core/src/runtime/task-reader.outside.test.ts`);
  - `countInstances` by variable conditions stops at `variableCountMost` where your surface sets it
    (the MCP server at `VARIABLE_COUNT_MOST`, 5,000), since the history's count reads every row the
    query finds: it reads one row past the cap first, and where the history holds it the cap is the
    lower bound, with no count sent; a query over instance ids stays exact
    (`packages/connectors/c7/c7-core/src/runtime/instance-search.variables.test.ts`);
  - a count read from the listing of the instances with an incident is a lower bound past its stop
    (**With incident** above;
    `packages/connectors/c7/c7-core/src/runtime/instance-search.cap.test.ts`).
- **Engine REST rules:** dates (`toEngineDate`, `engineDateInput` in a `DateInputReading`:
  `OFFSET_REQUIRED` refuses a time without an offset, `UTC_WITHOUT_OFFSET` reads it as UTC;
  `engineDateMillis`, `latestEngineDate`), true-only and `…Like` filters (`trueOnly`,
  `complementaryFlags`, `engineLike`, `engineKeyList`), one tenant's runs (`tenantQuery` for the
  SDK, `tenantPortQuery` for the port, `tenantBody` for a body), paired sorting
  (`engineSorting`), the one order of an instance's history (`INSTANCE_HISTORY_ORDER`, the
  `sorting` of `POST /history/activity-instance`: by start, then by occurrence, then by id, a
  total order, so pages cut by offset neither repeat nor skip a step of parallel branches or of a
  multi-instance's items, which start within a millisecond; the CLI's `inspect --history`, an
  instance's detail and the engine module's cockpit history read it, and `historySorting` puts a
  caller's sort key before it, so the ties of any key page alike), variable writes and typing
  (`toEngineVariable(s)`, which refuses a value that
  is or holds a number that is not finite, since JSON would carry it as null; `autoTypedValue`),
  incident recovery (`incidentRecovery`, over `BUILT_IN_INCIDENT_TYPES`, the two types the engine
  raises itself), the root incident (`isRootIncident`, and `rootIdOfCopy`, the root incident a
  copy stands for: Camunda 7 copies an incident of a called instance up its call chain, each copy
  naming its root in `rootCauseIncidentId`; one without that field is a root, the one reading of
  the status triage, the inspection, the retry plan, the runtime, the engine module and the C7
  adapter), the multi-instance body (`isMultiInstanceBody`, `elementOfActivity`,
  `multiInstanceBodyOf`: Camunda 7 names the scope a multi-instance activity runs its items in by
  the activity's id with `#multiInstanceBody`, the diagram the activity alone. The rule: a count,
  a group or a badge of an element, and the contract's `elementId` (the runtime's element counts,
  incident search and variable scopes), put the body on its element, as the CLI's `--until` check
  does (the throughput counts the items' passes alone); a row or a cause the engine module keys on
  the engine's id, of one failure (an incident, a job, a copy's root) or of a cluster read and
  fixed by that id (the incidents dashboard rows, the health causes, the cluster detail), keeps
  the body's own id and is named by its element; a read or a write that needs the body's own id
  (an element's page of incidents, the C7 adapter's move) names it; a filter of the instances that
  wait at an element (the contract's `activeElementId`) asks for the element and its body, so it
  finds an instance whose token waits only at the body, which the element's counts hold (#838),
  while the CLI's selectors of a workflow (`--until activity:`, `advance --activity-id`,
  `retry --activity-id`) take the engine's id as `inspect` and `status` show it, a body's own
  included, so a wait that holds leaves `advance` a wait there to move. An instance's detail puts
  its wait states and root incidents on the element too, so its screens mark and name them there,
  while each root incident's cause keeps the body's own id (`getInstanceDetailWithCauses`). Outside
  the rule, an instance's path keeps the body's run under its own id beside its items' runs, which name
  the element, since the editors' move rules count an element's unfinished runs as its tokens, and
  an incident's own element in its detail names and marks the body by its own id), the raw variable read
  flag (`RAW_VARIABLES`, and `RAW_VARIABLES_QUERY` for a port's query), the history timeline
  (`timelineOf`), the request that holds an incident's cause (`CAUSE_OPERATIONS`, an operation id
  per built-in type) and the cause of a failure (`causeOf(text, fallback)`: the root cause of a
  stack trace or error details by engine-core's `RootCauses.of`, else the fallback, such as the
  incident's message).

The routes come from one OpenAPI spec of the Camunda 7 REST API, Operaton's, vendored as it is and
corrected with RFC 6902 patches: the same 399 operations as CIB seven's and Camunda 7's, which
differ in descriptions, in the name of a task's form reference (`operatonFormRef`,
`camundaFormRef`) and in `TelemetryInternalsDto`. Neither the spec nor its generator ships: the
package carries the two tables only.

## What it leaves to you

No HTTP and no authentication, and nothing but engine-core at runtime. It names no command, flag
or tool: next steps are structured (`{ action: "retry", processInstanceId }`), errors are
`WorkflowError`s with a `reason` (`{ kind: "selection-ambiguous", candidates, more }`), and your
code words both. The English texts that describe the engine's state are the package's: the
finding messages of the status triage, its truncation notes and the summaries of planned writes
(`execute job j1`).

One port serves the whole API family: the vendors differ in runtime configuration, never in this
package.

## Who uses it

- [`@miragon/pulse-cli`](https://www.npmjs.com/package/@miragon/pulse-cli) bundles it: `inspect`,
  `status`, `wait`, `advance` and `retry` run on it, and its command catalog takes each
  operation's effect from the route table.
- [`@miragon/pulse-engine-connector`](https://www.npmjs.com/package/@miragon/pulse-engine-connector),
  the engine module that serves every dialect, runs it as the MCP tools
  `engine_inspect_process_instance` and `engine_status`, builds its cockpit's failure clusters
  and health verdict from the same rules, flags its instance rows with `withIncidentAmong`, takes
  the filter of its instance list, its scope counts and `engine_list_process_instances` from
  `withIncidentBody`, sends the list's search and its chips as `searchedInstances` and checks a
  history query by incident with `unrecordedIncidents`. Its
  engine suite runs `C7Runtime` over the server's own wire, the generated SDK through its engine
  port, against the conformance kit's read laws on real engines; no tool runs the runtime. On that
  wire an integer beyond 2^53 arrives as a string of its exact digits, which `InstanceDetailReader`
  writes as the same number the adapter's wire gives, the variable laws `variableLossless` and
  `variableEndedLossless` reading such a Long on a running and on an ended instance, and
  `plainVariables` keeps such a whole number as `{ type, value }`, so the model's
  `engine_inspect_process_instance` tells it from a String.
- Pulse for VS Code and Pulse for Orca bundle it in their C7 adapter: its `C7Runtime` answers
  every read of the engine contract over the adapter's wire, whose failures the adapter words (an
  instance's panel through `loadInstance`), its commands read what they check before a write
  over the same port (a move's token with `findActivityTree`, a migration's running instances with
  `readHistoricInstances`, a Stop's batch with `readBatchStatistics` and `findHistoricBatch`), the
  adapter reads every answer of its writes through `JsonView` and checks every id it writes with
  `isEngineId`, an incident's retry and the incident list take
  its job or external task from `incidentRecovery`, its details their request from
  `CAUSE_OPERATIONS`; a variable change without a type that is no JSON string, object or array is
  typed by `autoTypedValue`, every change is sent in the form of `toEngineVariable`, and every "with
  incident" (a process's and a version's count, an instance list's scope and its rows' flags) is the
  runtime's of `with-incident.ts`.

## Testing helpers

`@miragon/pulse-c7-core/testing` exports the verified workflow fixture, the status fixture, wait
states of every kind, `fakePort` (a recording port over canned answers that refuses any operation
without a route), `turningTies` (a route that answers a list's window over rows in the engine's
order, every run of rows its one sort key cannot tell apart turned one place further on each
request, as a database may order them anew; `turnTies` turns them once) and `fakeClock`. It also
exports the rules behind the entry's functions that tests reach directly, and `INSPECT_OPERATIONS`,
`STATUS_OPERATIONS`, `WITH_INCIDENT_OPERATIONS` and `RUNTIME_OPERATIONS`, the operations each
composite and the runtime's readers send: a port that maps operations one by one holds its table
equal to them in a test.

`seedC7TenantWorld` deploys the kit's tenant world (`WORLD_TENANT_DEPLOYMENTS`, each deployment
with its `tenant-id`), starts the instances its plan names to fail (`WORLD_TENANT_INSTANCES`),
waiting until each holds its root incident, and then those that wait at a user task
(`WORLD_TENANT_WAITING`), each holding its open task once its start answered, and
`removeC7Deployments` deletes deployments again with what runs on them;
the C7 adapter's suite seeds it into an engine of its own, the engine connector's beside its world
for one case and removes it. `seedC7World` and `seedC7CommandWorld` seed the conformance world of
`@miragon/pulse-engine-core/testing` into a Camunda 7 engine of the family over its REST API: they
take the engine's REST root, a fetch-shaped `send` (`fetch` itself fits), a `wait` between polls,
the world's plan (engine-core's `WORLD_*` values fit its types as they are, a Long beyond 2^53,
`{ long }`, sent as raw JSON of type `Long`) and the diagram text of each process, and answer the engine's ids as plain strings, which your harness brands into
engine-core's `SeededWorld` and `CommandWorld`; its unknown ids are fixed. `seedC7JobWorld` seeds
the kit's job world (`WORLD_JOB`, `WORLD_JOB_INSTANCES`) from `world/invoice.bpmn`, whose one task
runs as a job and fails while its instance's `outcome` is not `completed`, retried an hour later
(`failedJobRetryTimeCycle` R3/PT1H): one job fails once and keeps 2 retries, one completes, and one
runs out of them (its retries set to 0, which raises its incident) before its instance is canceled,
which deletes it; the C7 adapter's suite seeds it after the read laws and before the command
world, the engine connector's after the read laws and the model's lists. The world's diagrams are
files of the repository, not of the package:
[`packages/connectors/c7/c7-core/world/`](https://github.com/Miragon/pulse/tree/main/packages/connectors/c7/c7-core/world).

`C7_BOARD_ENGINE` is a board and a model: the text of a board file over one engine with every
widget and a refused one, that engine's answers to the board's reads (`C7RecordedAnswer`: method,
decoded path, query and JSON body, and the JSON answered), recorded from the seeded world on
Operaton 2.1.5 (made anew on 2026-11-21, when the element statistics read the incidents at call
activities alone, and again that day, when the definitions read their root incidents; on
2026-11-25 its incidents' request asks 52 rows rather than 51, which the three it answers do not
change; made anew on 2026-11-27, when the open incidents name their versions by
`GET /process-definition?processDefinitionIdIn` rather than a second read of the statistics, and
on 2026-12-06, when the counter at an element asks for the element's multi-instance body too), and
the board they give in the JSON form of
[`@miragon/pulse-board`](https://www.npmjs.com/package/@miragon/pulse-board) (`BoardData`). It
ships here because this package makes the requests: the MCP server's engine connector and the
editors' C7 adapter each serve the answers to their own wire on the transport's recorded engine
(`startRecordedEngine` of `@miragon/pulse-http/testing/loopback`) and must build exactly that board,
so a board shows the same numbers on every surface without an engine. A request the runtime changes
misses its answer and is named. No script of the repository records the answers, so they are
recorded by hand, as they were the first time: seed the world with `seedC7World` into
`operaton/operaton:2.1.5` at history level FULL, let both wires build the board through a proxy in
front of the engine that keeps each request (method, decoded path, query and JSON body) with the
JSON the engine answers, check that both build the same board, and write the board file, the answers
and that board into `packages/connectors/c7/c7-core/src/testing/board-engine.json`.

`C7_SCREEN_ENGINE` is the same for the screens Pulse's surfaces share
([`@miragon/pulse-screens`](https://www.npmjs.com/package/@miragon/pulse-screens)): one engine's
answers to the screens' reads, the time a surface builds them at (`asOf`) and the screens they give
in their JSON form: the engine screen (`expected.engine`, `EngineScreenData`); the instance
screens (`InstanceScreenData`) of DSP-3001, which waits at its call activity for the root incident
of the instance it called (`expected.instance`), and of that called instance, which holds it
(`expected.calledInstance`); the process screens (`ProcessScreenData`) of pulse-order at its
latest version (`expected.process`) and at its version 1 (`expected.olderVersion`) and of
pulse-dispatch (`expected.callingProcess`); and the first page of every instance of pulse-order's
version 1 with the counts of each scope (`expected.instanceList`, `InstanceListData`); and what
the finder finds by ORD-1003 and by the id of the instance DSP-3001 called (`expected.find`,
`expected.findById`, `FindScreenData`). The editors' C7 adapter and the MCP server's SDK wire build
each exactly. Its answers come from one run of their own, first recorded by hand on 2026-11-20 as the board's; since #941 a script records them, after
`pnpm build`, with Docker, from the repository's root:

```sh
pnpm record:c7-screens
```

Its first half, the engine connector's `record:c7-screens`
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/c7-screen-engine.record.test.ts`),
starts `operaton/operaton:2.1.5` at history level FULL, seeds the world with `seedC7World`, puts a
recording proxy in front of the engine that keeps each request with what the engine answers, reads
every screen over the MCP server's SDK wire with the clock held at the second after the seed, fails
on an answer the recorded engine could not replay, and writes the answers, sorted as the status
world's are, with the screens into `packages/connectors/c7/c7-core/src/testing/screen-engine.json`;
then the script builds this package and checks that the C7 adapter builds the screens and the
finder's hits over those answers exactly. Two runs ask the same requests and give the same screens
but for the engine's ids, the instants and the milliseconds a step of an instance's path took.
So every id the answers name is that engine's, and every screen built over them reads the same instances
and versions; one that reads more is recorded again with the others in one run, never joined from
another recording, whose ids are another engine's (`C7_BOARD_ENGINE` is a run of its own). An
answer that is no JSON (a job's stack trace) keeps its text and content type (`C7RecordedAnswer`).
A run anew moves the ids test:web's chain engine names: its copy of the answers
(`apps/mcp-server/test-host/fixtures/chain-engine.json`, held to them by
`scripts/recorded-engine-copy.test.mjs`) and the ids `apps/mcp-server/test-host/chain-engine.ts`
and its specs name follow it. The engine connector's engine suite holds that a world seeded on CIB
seven or Operaton answers the instance paths in the recorded order (`INSTANCE_HISTORY_ORDER`).

`seedC7StatusWorld` seeds the status world into an engine of the family over the same
`C7SeedEngine`, its diagrams part of the package (`C7_STATUS_WORLD` names its processes, instances
and the job its batch names): the cases where the status triage, the chat overview's health and
the web app's verdict could count apart, none of which the conformance world, shared with Camunda
8, holds. A call chain: `pulse-status-dispatch` calls `pulse-status-label`, whose service task
fails, so the label holds the root incident and the call activity a copy. A multi-instance user
task, `Activity_ApproveEach`: one instance's three items wait there, another's body
(`Activity_ApproveEach#multiInstanceBody`) fails. A batch that sets the retries of a job no engine
holds, whose incident lies outside any process; the seed suspends it once its incident stands, so
its monitor job is no executable job and the jobs the status counts hold still. The same key in
three processes: `pulse-status-label` deployed once more in each of the tenants `pulse-north` and
`pulse-south` (`C7_STATUS_WORLD.tenants`); the dispatch, which has no tenant, calls the label in
`pulse-north` (its `calledElementTenantId`), so the chain's root incident stands on a tenant's
version, and a label started in `pulse-south` fails alike, so the same failure of one key stands
in two tenants, which the status triage's groups and the overview's causes keep apart, a process
each. Each case is seeded once the one before settled, so the incidents come in one order.

`C7_STATUS_ENGINE` is that world recorded on operaton/operaton:2.1.5 twice, at history level FULL
and at NONE (`engines`, named `full` and `none`): each engine's answers to the reads of
`engine_status` and of the CLI's `pulse status` (both `readStatus`, its round one and the root
causes of round two), of the web app's verdict feed and of the chat overview's health feed at one
instant (`asOf`), and what each of the four gives from them (`expected`: `cliStatus`, what
`pulse status` prints, the recorded engine's port left out; `engineStatus`; `verdict`; `health`),
and what the MCP server's three judge at the two thresholds on the world's edge (`atEdges`:
`ENGINE_HEALTH_CRITICAL_INCIDENTS` at the root incidents `engine_status` counts, where each says
critical, and at one more, where each says warning; the CLI takes no threshold). The CLI over its
own wire and the MCP server's tool and feeds over the generated SDK serve the answers on
`startRecordedEngine` with the clock at `asOf` and must give exactly that JSON and those verdicts
(`apps/cli/src/cli/status-world.numbers.test.ts`, and in the engine connector
`src/tools/engine-status.numbers.test.ts`, `src/data/screens/verdict-data.numbers.test.ts` and
`src/data/health-data.numbers.test.ts`), so a surface that counts a copy, the body or the incident
outside any process otherwise fails its own test, and a verdict that counts a root incident once
too often or not at all turns at one of the edges. `src/testing/status-engine.test.ts` holds the
four to each other where they relate (the verdicts alike, the health's processes' count, last
hour, affected activities and causes over the processes' root incidents alone, the incident
outside any process apart, a key's two tenants two processes on every one) and each case to what
it means, and the engine connector's engine suite
holds the world seeded on CIB seven or Operaton to the recorded figures
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/status-world.engine.test.ts`).
Capped reads (more than 2,000 open incidents, more than 100 batches with failed jobs) stay cases
of a fake port.

`C7_STATUS_SCREENS` holds the screens the multi-instance body changes, Camunda 7's alone (Camunda
8 has no such body, so the conformance world's `C7_SCREEN_ENGINE` and `C7_BOARD_ENGINE` stay
without it): the answers of the status world's engine at FULL, from the same run and instant as
`C7_STATUS_ENGINE`, to the reads of the process screen of `pulse-status-approval`
(`expected.process`), its version's running instances at `Activity_ApproveEach`
(`expected.instances`), the instance screen of APR-139-2, whose body holds the root incident
(`expected.instance`), and a board with a diagram of that process and a counter at that element
(its file in `text`, `expected.board`). The editors' C7 adapter and the MCP server's feeds over the
generated SDK build each exactly (the adapter's `test/c7-status-screens-numbers.test.ts`, the
connector's `src/data/screens/status-screens.numbers.test.ts`); `src/testing/status-screens.test.ts`
holds that each puts the body's root incident on the element it repeats, beside the items waiting
there, and that the list and the counter at that element hold APR-139-2, whose token waits only at
the body, beside APR-139-1 (made anew on 2026-12-06 with them, #838), and the engine suite holds a
world seeded on CIB seven or Operaton to their figures. Its answers hold the reads of the
cockpit's jobs beside the model's job list of the same jobs too (the whole engine's, which hold the
batch's jobs outside any process, a process's in a tenant, those without retries), which the
connector's `src/data/screens/job-list-data.numbers.test.ts` holds equal over them, without an
expected form of their own (made anew on 2026-12-07 with them, #841 M6), and of the model's task
lists beside the process and instance screens of the same tasks (the whole engine's, the approval's,
at its multi-instance user task, of its version there and of APR-139-1, whose items wait there),
which the connector's `src/data/screens/task-list-data.numbers.test.ts` holds to each other (made
anew the same day with them, U6).

Unlike the board's recording of the conformance world, a script records both,
after `pnpm build`, with Docker, from the repository's root:

```sh
pnpm record:status-world
```

Its first half, the engine connector's `record:status-world`, starts the two engines, seeds the
world into both, puts a recording proxy in front of each, reads the three server surfaces with the
clock held at the second after the seeds, by default and at the two edges, and writes the answers
and what the surfaces gave into `packages/connectors/c7/c7-core/src/testing/status-engine.json`,
failing on an answer the recorded engine could not replay (no 200, a parameter twice, a body that
is no JSON, a request answered otherwise when asked again), then reads the three screens of the
engine at FULL through a proxy of their own and writes their answers and what the feeds gave into
`packages/connectors/c7/c7-core/src/testing/status-screens.json`. It sorts the answers by their
method, their path with the engine's ids masked and their query's names, so a recording made anew
moves only what changed. Its second half, the CLI's, runs `pulse status` over the answers just
written, fails on a request they do not answer and writes what it printed; then the script builds
this package and checks that the C7 adapter builds the screens over their answers exactly. Two runs
give the same expectations but for the engines' ids, instants and the milliseconds a step took (the
instance screen's path durations).

## Help and feedback

- **Documentation:** the Pulse servers, CLI and modules built on these rules are explained at [miragon.github.io/pulse](https://miragon.github.io/pulse/).
- **Bugs and ideas:** found a bug or missing something? [Open an issue](https://github.com/Miragon/pulse/issues).

## Contributing

How the spec, its patches and the route table are generated and refreshed is in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
