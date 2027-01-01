# Runtime contract

- Status: accepted
- Last reviewed: 2026-12-31 (a wait names its job: `jobId` of a `workerTask`, `asyncContinuation`
  and `timer` wait, optional, held by a read law to the jobs the instance's job search lists, #963:
  83 read laws); 2026-12-15 (an open task names its assignee: a read law holds both dialects to
  the assignee each one's order diagram gives the review, `WORLD_TASK_ASSIGNEE`, on the task the
  search lists and on the instance's user task wait, #941: 82 read laws); 2026-12-09
  (`EngineCommands` holds the cancel of one root instance too,
  engine-core's `InstanceCancellations`, a port outside `ProcessCommands` the C7 adapter does not
  answer; the C8 adapter answers it and the variable port beside the retry where the connection says
  the profile writes, #842 S9 and S8);
  2026-12-08 (each write a port of its own: `ProcessCommands` split into
  `IncidentRetries`, `VariableChanges`, `TokenMoves`, `BulkCancellations` and
  `InstanceMigrations`, their intersection kept, each port's laws a set registered on its own, and
  `EngineAdapter.commands` says by its methods which ports a dialect answers, and the Stop of a
  migration operation a law the migration and the bulk port hold together, #842 S2: 16 command
  laws);
  2026-12-08 (two incidents of one failure share one cause: a tenant law holds the
  tenant world's three failing labels, across tenants and versions, to one `IncidentCauses` key at
  their element, apart from a failure at another element, grouped by process and tenant as one and
  two, on both dialects, #671 S1: 8 tenant laws);
  2026-12-07, after the job-worker user tasks (a user task wait names its task:
  `taskId`, `createdAt` and `priority` of a `userTask` wait, optional, each dialect's where it reads
  it, held by a read law to the task the instance's task search lists, a job-worker user task's by
  its job's key where the search lists a part: 81 read laws); 2026-12-07,
  last (a cluster's job-worker user tasks: `countOpenTasks` counts them
  beside its Camunda user tasks, a search that cannot list one names its pages a part, and an
  instance waits at one as at a user task; a read law holds both dialects to no part over the
  world: 80 read laws); 2026-12-07, later (the open user tasks: `searchOpenTasks` and
  `countOpenTasks` stand in `ProcessRuntime`, an engine's user tasks not yet ended by process,
  version, tenant, instance and element, oldest first, held by three read laws on both dialects and
  a tenant law over the tenant world's claim, a process of its own in `pulse-north` whose instance
  waits at its user task: 79 read laws, 7 tenant laws); 2026-12-07 (an instance's own variables:
  `getInstanceVariables` stands in `ProcessRuntime`, the variables of an instance's scope, running
  or ended, one of them whole by its name, a cluster's long value listed as its cut preview, held
  by four read laws on both dialects: 76 read laws); 2026-12-06 (the jobs: `searchJobs` and
  `countJobs` stand in `ProcessRuntime`, an engine's open jobs by process, version, tenant, instance and element, those without retries
  apart, held by three read laws, a tenant law and two job laws over a job world of their own on
  both dialects: 72 read laws, 6 tenant laws, 2 job laws); 2026-12-01, last (the open incidents by
  element and type, their count and one by
  its id: `countIncidents` and `getIncident` stand in `ProcessRuntime`, held by four read laws on
  both dialects: 69 read laws); 2026-12-01, later (the tenant in the filters: instances and open incidents of one
  tenant's processes, a process across its versions in its tenant, `null` for those of none, held
  by two tenant laws over the tenant world's instances on both dialects: 5 tenant laws);
  2026-12-01 (time windows: instances by when they started or ended, incidents by
  when they were raised, each window from its after bound inclusive up to its before bound
  exclusive, held by five read laws on both dialects: 65 read laws); 2026-11-30 (an incident's
  cause and the live verdict's incident half stand in the contract, `IncidentCauses` and
  `Verdicts`, moved from c7-core, which applies them for the CLI and the MCP server, the two
  `verdict:` laws judging the world over each dialect's reads and an `incidents:` law holding its two incidents to one type: 60 read laws); 2026-11-21, later
  (the definitions and versions count their open root incidents,
  `incidents`, exactly or as a lower bound, held by two laws on both dialects, which the engine
  screen of the web app and the engine tab show as their column "Incidents"); 2026-11-21 (a law
  holds a business key's match whole on both dialects, which the
  web app's search across engines relies on; Camunda 8 gives a called instance its caller's
  business id); 2026-11-20 (the web app's process screen shows the hint where the history misses
  running instances, by the screens' `HistoryGaps`); 2026-11-20 (the variable dialog offers each refused kind of condition disabled with its reason, the owner's decision that day); 2026-11-20 (a C7 engine at history level NONE: what the instance search, its
  count and the other reads answer there, pinned on Operaton and CIB seven; a count without an
  incident subtracts only the instances with one the history holds, so it counts what the search
  lists and never falls below 0, which a read law holds on Operaton and CIB seven, at NONE too,
  and on a local Camunda 8.10.9 cluster with H2 and no security, the one Camunda 8 leg that has
  run it; a screen shows a hint where the history misses instances the runtime runs and nothing
  falls back to the runtime (owner decision 2026-11-19), told from the contract's own reads over
  the engine, a process or a version);
  2026-11-15 (three read laws for the lists a board reads: incidents newest
  first, pages of root incidents without gaps, every page of instances but the last full; the
  read laws hold for the C7 family's one implementation of the reads, c7-core's `C7Runtime`,
  over two wires: the C7 adapter's and the MCP server's generated SDK;
  an adapter brings its BPMN dialect and the local engine's endpoint,
  the host kit's `EngineRoot` chooses between the adapters; what a Camunda 8 cluster answers, through the C8 adapter's runtime,
  proven by the read laws on a local cluster); 2026-11-14 (on the C7 family "with incident" is an
  open incident the runtime holds now, on every history level; the read laws run on a C7 engine at
  history level AUDIT too); 2026-11-11 (a number holds a double); 2026-11-10 (the plug every dialect
  family provides; a whole number holds 64 bits); 2026-11-09 (the engine contract is the engine
  family's core `@miragon/pulse-engine-core`, with the four changes Camunda 8 needs)

## Context

C7 family engines and Camunda 8 expose similar runtime data with different
vocabulary, identifiers and consistency. In C7 `processDefinitionKey` is the BPMN id;
in C8 `processDefinitionId` is the BPMN id and `processDefinitionKey` an int64 per
version. C7 copies an incident to every parent of a call chain; C8 keeps it in the
child. C7 stores engine stack traces; C8 has the worker's or the engine's error message. C8
search results are eventually consistent and page with cursors.

## Decision

### Three ports

The engine's ports are interfaces of the engine contract, the package
`@miragon/pulse-engine-core` (`packages/connectors/engine/engine-core/src/ports`); what they
exchange lives in `packages/connectors/engine/engine-core/src/model`. It is the shared language of
the dialects, a package of its own since 2026-11-09 and the core of the engine family, the neutral
layer above the dialects (owner decisions 2026-11-08 and 2026-11-09), and the one contract of the
runtime view both editor hosts run (owner decision 2026-11-09 on #585): the runtime view's ports,
core, model reader and host kit, the C7 adapter and the hosts import it directly, and the ports
only the editor hosts need (`EngineAdapter`, the local ports) live in the runtime view's
`packages/core/runtime-view/src/ports`. Adapters implement the ports with classes
([code-structure.md](code-structure.md)).

`ProcessRuntime` (`ports/process-runtime.ts`) has one method per
engine question:

| Method                       | Question                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `describeEngine`             | Which product and version answers?                                                                                                   |
| `listDefinitions`            | Which processes are deployed, latest version, running, with-incident and open root incident counts?                                  |
| `listVersions`               | Per version of one process: running, with-incident and open root incident counts, newest first                                       |
| `getDiagramXml`              | The deployed XML of one version                                                                                                      |
| `getElementStatistics`       | Per element of one version: active, incidents raised here, incidents in called instances                                             |
| `getCalledProcesses`         | Per call activity of one version: the process it calls and the deployed version its binding starts                                   |
| `searchInstances`            | Instances by version, process, tenant, lifecycle, incident, business key, active element, variables, start, end; cursor paging       |
| `countInstances`             | How many instances the same filter finds, without paging; a lower bound with `atLeast` when the engine stops counting                |
| `listVariableNames`          | The names of the variables the instances of one version hold, at any scope, once each, the most held first; a hint, not complete     |
| `getInstanceDetail`          | Wait states (across called instances), root incidents, called instances, variables, the path (elements run, with start and end)      |
| `getInstanceVariables`       | The variables of one instance's own scope, running or ended; with a name that one alone and whole; `undefined` for an unknown one    |
| `searchIncidents`            | Root incidents by process, version, tenant, instance, element, type or the time they were raised; cursor paging                      |
| `countIncidents`             | How many root incidents the same filter finds, without paging; a lower bound with `atLeast` when the engine stops counting           |
| `getIncident`                | One open root incident by its id, as the search lists it; `undefined` for an unknown, resolved or copied one                         |
| `getIncidentDetails`         | The complete stack trace or error message of one incident                                                                            |
| `searchJobs`                 | Open jobs by process, version, tenant, instance, element, or those without retries alone; fewest retries first, then by id; paged    |
| `countJobs`                  | How many jobs the same filter finds, without paging; a lower bound with `atLeast` when the engine stops counting                     |
| `searchOpenTasks`            | Open user tasks by process, version, tenant, instance, element; oldest first; paged                                                  |
| `countOpenTasks`             | How many open user tasks the same filter finds, without paging; a lower bound with `atLeast` when the engine stops counting          |
| `getBulkOperation`           | State and item counts of one bulk operation; `undefined` when the engine does not know it (any more)                                 |
| `getBulkFailures`            | At most 100 reasons why items of a bulk operation failed, each naming its instance when the engine can; `[]` when none failed        |
| `proposeMigration?`          | The engine's mapping of elements between two versions (`MigrationPlan`); absent, with `checkMigration?`, where an engine cannot plan |
| `checkMigration?`            | The problems the engine finds in a plan, each naming its mapping when it can (`MigrationCheck`); tokens are not its concern          |
| `refusedVariableConditions?` | The kinds of variable condition the engine refuses (`ordering` on a value, `date` on a point in time); each fails as `unsupported`   |

`InstanceDetail.path` lists the instance's own element runs (`ElementRun`: element, start,
end, canceled) in start order; called instances keep their own path. A run that has not
ended has no end. An engine may record an element only once it really starts (C7 starts an
async element when its job runs), so the core counts the elements an instance waits at as
reached when it marks the flows taken.

The writes stand apart from the reads, so that a connection without write access simply has
none ([writes.md](writes.md)), and each write meaning is a port of its own
(`ports/process-commands.ts`): `IncidentRetries` (`retryIncident`), `VariableChanges`
(`setVariable`), `TokenMoves` (`moveToken`), `BulkCancellations` (`cancelInstances`,
`stopBulkOperation`) and `InstanceMigrations` (`migrateInstances`). engine-core admits each alone
once both dialects run its laws; `ProcessCommands` is their intersection, what an engine that
answers every port implements:

| Method              | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `retryIncident`     | Give the failed job or worker task behind one root incident one more attempt                                                                                                                                                                                                                                                                                                                                                           |
| `setVariable`       | Set an instance-scope variable from `{ name, valueJson, type? }`; `type` is the engine label read before, kept on write                                                                                                                                                                                                                                                                                                                |
| `moveToken`         | Move the one token at `fromElementId` of the instance itself to `toElementId` with a `reason`, in one atomic request: start before the target, then cancel exactly that token. `rejected` when the instance is unknown or ended, the reason is blank or invalid (`MoveReasons`), or the source holds no token, several tokens or a multi-instance body. Which targets make sense is core policy ([writes.md](writes.md)), not contract |
| `cancelInstances`   | Cancel the given instances (`{ reason? }`, which the engine keeps) as one asynchronous bulk operation; returns its `BulkOperationId` at once                                                                                                                                                                                                                                                                                           |
| `migrateInstances`  | Migrate the given instances with a `MigrationPlan` as one asynchronous bulk operation of kind `migrateInstances`; ended and unknown ids are skipped, nothing left to migrate is `rejected` ([migrations.md](migrations.md))                                                                                                                                                                                                            |
| `stopBulkOperation` | Halt a bulk operation: it stops running and soon cancels nothing more; what is done stays done; stopping an ended one resolves, an unknown one is `rejected`                                                                                                                                                                                                                                                                           |

`EngineAdapter` (`packages/core/runtime-view/src/ports/engine-adapter.ts`, in the runtime view, not
in engine-core: connections, credentials and web UI links are the editor hosts' business) is the
plug every dialect family provides:
given an `EngineConnection` (endpoint, credentials, the profile's `timeout`, where it names one, and
whether the profile is read-only) it returns a `ProcessRuntime` and,
when the family can write, the commands of the ports it answers (`EngineCommands`: each port
whole or not at all, so the methods it has say which ports; the C7 adapter answers all but the
cancel of one root instance, the C8 adapter the retry, the variable change and that cancel where
the connection says the profile writes, #842 S4, S9 and S8, a cancel no panel offers). The panels hide the actions of a port the engine does not answer. `webUi(webUiUrl)` takes the configured URL
of the engine's web UI and, when it fits the family's web UI, returns an `EngineWebUi`:
its `name` ("Cockpit", "Operate") and the routes into it: `overviewUrl()` (its start page,
for the engine overview), `instanceUrl(InstanceSummary)` and
`definitionUrl(DefinitionRef)`. A link needs neither endpoint nor credentials, so the URL
is not part of the connection; a target without one gets no web UI. The adapter
knows the routes; nobody guesses the web UI from the endpoint. The composition root holds
one adapter per dialect of a target, and the host kit's `EngineRoot` it builds from them is the
only place that chooses between them. An adapter also brings its `BpmnDialect`, the vocabulary
of its vendor's BPMN files, which the model reader of the local sources reads them in, and, for
the C7 adapter, the endpoint of the local engine a host falls back to.

### Local sources

Next to it the runtime view's ports hold `ModelSource` and `CodeLocator`, the ports for
the local `.bpmn` file and the code that implements an element, and the `WorkspaceFiles`
seam they read through. They are no engine questions: the model adapter implements them
for any workspace, and the conformance kit does not cover them
([local-sources.md](local-sources.md)).

### Rules

- **Own vocabulary.** `bpmnProcessId`, `definitionId` (one deployed version),
  `instanceId`, `elementId`. Ids are branded opaque strings, never numbers.
- **Facts, not interpretations.** Adapters deliver facts and normalise engine quirks
  (UTC ISO timestamps, lossless big integers, root incidents only, error mapping, the
  root cause of an engine's stack trace). The core interprets: grouping, overlays, notices.
- **Optional fields, no capability flags.** What one engine cannot deliver is an
  optional field (`details?`, `calledFromElementId?`, `retriesLeft?`). A real capability
  gap is an optional method (`proposeMigration?` and `checkMigration?`, as a pair; without
  them the core offers no migration, and an engine that migrates has them), never a flags
  object that can disagree with behaviour. The one declaration is
  `refusedVariableConditions?()`, and the laws hold it to behaviour: what it names fails as
  `unsupported`, everything else answers correctly, and the variable dialog offers each refused
  kind disabled with its reason and never applies one (the owner, 2026-11-20). `ordering` is
  _greater than_ and _less than_ on a value (`valueJson`), `date` every condition on a point in
  time (`at`), _after_ and _before_ included. No engine family enum crosses the port.
- **Errors.** A missing single item is `undefined`. Everything else throws
  `RuntimeError` with a closed `failure` (`unreachable`, `unauthorized`, `forbidden`,
  `misconfigured`, `engineFailure`, `unexpectedResponse`, `unsupported` when the engine
  cannot answer this kind of question at all or the command's connection only reads (the
  write does not leave), and `rejected` when the engine refuses a command: unknown or
  closed incident, ended instance, invalid value, a move without exactly one token at its
  source, unknown bulk operation). `unsupported` concerns one view or one command and does
  not stop live updates.
  `new FailingRuntime(error)` is the one runtime that rejects every call with a given
  error (unreachable engine, unsupported target).
- **Counts** mean instances, not incidents (`withIncident`), on both engines. An instance with
  an incident is one with an open incident now; on the C7 family the runtime's, which every history
  level answers alike (c7-core's `with-incident.ts`), so the C7 adapter's harness runs the read
  laws on an engine at history level AUDIT as well as at FULL. Beside them a process and a version
  count their open root incidents (`incidents`, since 2026-11-21, `RuntimeCounts` of
  `DefinitionSummary` and `VersionSummary`): over every version of a process and per version, a
  copy Camunda 7 holds at a call activity of an incident in a called instance never counted, so a
  caller that waits for that incident is an instance with incident whose process counts no incident
  for it (order: 1, order v1: 1, order v2: 0, dispatch: 0 with 1 with incident, label: 1). The C7
  family reads them from the same one statistics read as the running instances,
  `/process-definition/statistics` with `rootIncidents=true`, its counts per incident type summed,
  an exact statistic; Camunda 8, which never copies an incident, counts the cluster's open
  incidents with one search per process and per version that has an instance with incident
  (`limit: 0`, its `totalItems`; none for one without, which holds no incident; at most eight at
  once), and where that search stops counting the count is a lower bound, `incidentsAtLeast: true`
  (`≥ 10,000` on a surface). The searches belong to `listDefinitions` and `listVersions`, so one
  that fails fails the read as a failed statistics read does, also for a reader that shows no
  incident count (a board's engine totals, a process screen's versions, the editors' tree). On
  Camunda 7 an incident outside any instance (a failed timer start event's job) counts at its
  version and process, never as an instance with incident: a process can count an incident with no
  instance with incident, which the screens' scope "With incident" admits too (`ProcessFilter`). Two laws hold the counts exact over the world on both dialects: "definitions: count
  the open root incidents over every version, exactly, never a copy in a caller" and "versions:
  count the open root incidents of each version, exactly, never a copy in a caller"; their
  saboteurs count a call activity's copy at the caller, a process by its latest version alone,
  every version of a process at each version, the instances with incident as incidents, or call
  a count within the world a lower bound. Each failing instance of the world holds one incident, so
  the laws cannot tell the incidents from the instances that hold a root incident of their own;
  each dialect's own tests pin that it counts incidents (c7-core sums the statistics' counts per
  incident type, c8-core takes the incident search's total, two for one instance with incident).
  The field is required: an implementation outside this repository answers it, a breaking change
  below 1.0.
  `countInstances(filter)` counts what `searchInstances(filter, …)` pages through, as an
  `InstanceCount`: exact, or with `atLeast` when the engine stopped counting (Camunda 8 at
  10,000), and never below 0. The laws require an exact count over the world and no count below 0
  in any scope; a sum over a lower bound is one
  too, and a board threshold at or above a lower bound reads "stopped counting", never calm.
- **History level NONE.** The C7 family's instance search and its count read the engine's history,
  which an engine at history level NONE does not keep, while its runtime still runs the instances.
  On the kit's world, on Operaton 2.1.5 and CIB seven 3.0.0, a suite of the C7 adapter pins every
  answer this item names (`packages/connectors/c7/c7-adapter/test/c7-history-none.engine.test.ts`).
  `searchInstances` finds no instance in any scope (the engine's, a process's, a version's;
  running, ended, with an incident or without one; by business key or by id) and fails nowhere.
  `countInstances` counts 0 wherever the history answers; where the runtime knows a filter with an
  incident whole it counts the runtime's instances (1 of order v1, 3 on the engine), which the
  search does not list. Without an incident it counts 0: c7-core subtracts from the history's
  count only the instances with an incident the history holds (its count of the runtime's ids in
  the scope), so the count is what the search lists at every level, never below 0 (AGENTS.md
  invariant 7); it subtracted the runtime's count until 2026-11-20 and counted -1 and -3 there,
  which a board's counter without an incident showed. A board at NONE shows 0 in its counters
  over the history, the runtime's count in a counter with an incident whose filter the runtime
  knows whole (with an element it reads the history and shows 0), no rows in its instance lists
  and the runtime's numbers in its engine totals and incident summary. The
  reads of the runtime hold: `listDefinitions` and `listVersions` count the running instances and
  those with an incident (order: 3 and 1; order v1: 2 and 1), `getElementStatistics` counts the
  active instances and the incidents per element, those in called instances too, and
  `searchIncidents` finds the open incidents. The reads that join the history come back short: a
  running instance's detail has its wait states and no path, a caller's detail names its called
  instance but not the incident raised there, an ended instance has no detail, and
  `listVariableNames` names no variable. The read laws do not hold there, so the suites run them
  at FULL and AUDIT only, all but one, which the suite runs at NONE too:
  `instances: no count is below 0, in any scope, lifecycle or incident filter`.
- **A hint where the history misses instances.** The owner decided (2026-11-19) that a screen shows
  a hint at history level NONE and that nothing falls back to the runtime's instances. The case is a
  history that does not hold instances the runtime runs. History level NONE causes it for every
  instance; a level raised from NONE while instances ran, a history cleanup by removal time with the
  `start` strategy (which can remove the history of an instance that still runs) and a login that
  may not read the history (not measured) cause it too, so the hint names the missing history, never
  the level. A screen tells it from the contract's own reads: it reads the running instances the
  runtime counts first, then `countInstances` over the same scope and every lifecycle, and the
  history misses instances when that count is the smaller. Over the whole engine, the running of
  `listDefinitions` summed against `countInstances({})` (5 against 0 on the world, both pinned), the
  rule serves every screen of an engine and the search across engines, also for a version or a
  process that runs nothing now; over one process (`countInstances({ bpmnProcessId })`) or one
  version (`listVersions`) it answers for that scope alone. In that order the two reads give no
  false hint on an engine that keeps its history: an instance that ends between them stays in the
  history, and one that starts between them only raises the count. Two cases stay blind: an engine
  at NONE that runs nothing reads as an empty one, and a history that still holds more instances
  than the runtime runs (a level lowered to NONE after a time at one that kept history) hides the
  missing ones; a comparison with the history's running instances alone would catch the second, at
  the price of a false hint whenever an instance ends between the reads. The contract has no member
  for the case. If these gaps are not acceptable, an explicit read (an optional member such as
  `instanceHistory?()`) would be one only the C7 family answers, which engine-core admits only by
  the owner's decision; a search that refused instead would take the diagram and the runtime's
  counts from Pulse for VS Code's definition panel, whose reads fail together. The screens' format
  holds the rule over one version (`HistoryGaps` of `@miragon/pulse-screens`: the version's running
  instances against the instance list's count over every lifecycle, where the list counts the
  version whole and the history did not stop counting), and the web app's process screen shows its
  hint since 2026-11-20 (`MissingHistoryNotice` of `@miragon/pulse-blocks`), the version's read
  before its list's, as the rule asks, and the list's counts only where read no earlier than the
  versions (their `asOf`), never a floor's answer of an earlier read; this extension's definition
  view shows none, since its refresh reads the versions and the history's counts on cadences of
  their own and at once (`DefinitionReads.refresh`), so its count over every lifecycle can be the
  older read and the hint would show where nothing is missing; the hint's words are a catalog of
  their own in the blocks, which its bundle leaves out. The web app's search across engines (since
  2026-11-21) holds the rule over the whole engine (the screens' `Finder`: the running instances of
  `listDefinitions` summed, then `countInstances({})`, in that order, the gap named
  `HistoryGaps.between` where the count is the smaller and no lower bound) and says per engine
  that the search finds only the instances in the history (`FindHistoryNotice` of the blocks); at
  history level NONE the search finds no instance at all, running ones included, so the hint names
  the missing history and nothing falls back to the runtime.
- **Statistics** always address one version (`definitionId`), never a process.
- **Incidents name their version.** `Incident.definition` is the `DefinitionRef` of the
  version the incident was raised in, so grouping by process and version needs no
  further call.
- **Statistics are disjoint.** `active` counts element instances without an incident raised at that
  element, so `active + incidents` is what the element holds; `incidentsInCalledInstances` marks
  active tokens whose called instance failed. One known exception, typed since 2026-11-30 (the
  owner's decision Q7 of #767): Camunda 8 splits a container's row with one incident search per
  container, and when that search stops counting (above 10,000 on Elasticsearch), or the version's
  diagram is missing or too long to read, the row keeps the cluster's counts, every incident inside
  the container in `incidents`, and says so, `undivided: true`. The rule does not hold for such a
  row: a surface shows that sum as incidents together, the split unknown and the running count a
  lower bound (the engine-core README states the rule once); the law that holds the counts apart
  also holds every row of the world divided, which the world never reaches
  ([c8-adapter.md](c8-adapter.md)).
- **Neutral work vocabulary.** A `workerTask` wait names its `taskType` (C7 topic, C8
  job type), and a C8 job-worker user task's job, of the type `io.camunda.zeebe:userTask`, is a
  `userTask` wait instead, as Camunda 7's user task is; `Incident.job?` names the unit of work
  that failed (C7 job or external task with its topic, C8 job key and type).
- **A wait names its job.** A `workerTask`, an `asyncContinuation` and a `timer` wait name, where the
  engine runs them as a job, that job's id (`jobId`, the id the job search lists), an optional
  field, so no runtime breaks: Camunda 7 its async continuations and timers (an external task is no
  job), a cluster its workers' and listeners' jobs (its timers are none). A `userTask` wait keeps
  its `taskId`, a job-worker user task's its job's key. A read law
  (`detailWaitNamesItsJob`) holds both dialects to it, in the instance and in those it called.
- **A user task wait names its task.** A `userTask` wait names, where its engine reads them, its
  task's id (`taskId`), creation (`createdAt`) and priority, optional fields, so no runtime breaks:
  the C7 family's from the task rows its inspection reads (`GET /task` of the inspected tree's
  instances), a cluster's Camunda user task's from the user task search of the instance's waits,
  and a job-worker user task's from its job, its key and creation time and no priority, since a
  job's priority orders the workers' activations; the task search cannot list such a task, so its
  pages there say they hold a part. A read law,
  `detail: a user task wait names the open task the instance's task search lists there, …`, holds
  both dialects to the tasks `searchOpenTasks({ instanceId })` lists for each instance of the world:
  each listed task is a wait's, by its id, element and creation, and a wait beyond them stands only
  where the search lists a part. The world holds no job-worker user task; the C8 adapter's engine
  suite holds the law over an instance that waits at two.
- **Calls are resolved by the adapter.** `CalledProcess` names a call activity's
  `elementId`, the `bpmnProcessId` it calls and, as `definition`, the deployed version its
  binding starts right now (latest, a fixed version, the caller's deployment, a version
  tag: the adapter reads its engine's attributes and applies its rules). Without a
  matching deployed version `definition` is absent. A call activity whose called process
  or version only an expression decides is left out; called instances say at runtime
  where such a call went. An unknown definition has no calls (`[]`).
- **Variables know their kind and scope.** `Variable.kind` is `string`, `integer`,
  `decimal`, `boolean`, `date`, `json`, `null` or `opaque` (serialized objects, bytes,
  files); `type` stays the engine's label for display. A variable set on an element
  (a task-local variable) has `scope.kind: 'element'` with that element's id.
- **Variable conditions.** `InstanceFilter.variables` holds `VariableCondition`s, all of
  which must hold (AND). A comparison (`equals`, `notEquals`, `greaterThan`, `lessThan`)
  carries its value as `valueJson`, so big integers stay exact and a JSON number never
  matches text: `42` finds the integer 42, `"42"` only the text, and `null` finds a
  variable whose value is null, never a missing one. A date comparison carries `at`, an
  `IsoTimestamp`, and compares points in time; text never matches a date. `greaterThan`
  and `lessThan` compare numbers and dates. `like` carries a `pattern` in which `*` is any run of
  characters and every other character, `%` and `_` included, stands for itself. A
  condition holds when the instance has a variable of that name, at any scope (the C7
  family matches task-local variables too, so a C8 adapter must as well), whose value
  satisfies it: `notEquals` never finds an instance without the variable, and a value
  of another type differs (`route ≠ 42` finds the text `"review"`). Ended instances
  match by their variables. An unknown name finds nothing, an empty list constrains
  nothing (unlike `instanceIds: []`). How letter case compares is the engine's (its
  database's) business, so no law pins it.
- **Bulk operations are facts about items.** `BulkOperation` has `id`, `kind`
  (`cancelInstances`, `migrateInstances`), `state` (`running`, `suspended`, `ended`), the optional
  timestamps `startedAt` and `endedAt` and the optional counts `total`, `completed` and
  `failed`. Counts are instances, never
  engine jobs, and `completed + failed` never exceeds `total`. All counts are optional:
  C7 forgets them once a batch ended, and C8 reports a total of 0 until it has set a
  batch up. An instance that already ended or an unknown id is skipped, not counted as
  failed. `BulkOperationId` is opaque and may stand for several engine batches. Each
  kind gets a method of its own (`cancelInstances`, `migrateInstances`; retry later),
  never a generic submit with a payload. An operation is worked off when it `ended` or
  when `completed + failed` reached a `total` above 0 (an engine may report 0 before it has
  set the operation up): an engine may keep an operation with
  failed items (a C7 batch with failed jobs never ends). `failed` may exceed the instances
  that really stayed behind (one ended between the submit and its turn), so callers decide
  outcomes by counting instances, never by `failed`. `BulkFailure.instanceId` is optional.
- **Migration plans are pairs of elements.** `MigrationPlan` names the source and target
  `DefinitionId` and `ElementMapping { sourceElementId, targetElementId }` pairs; which
  pairs make sense, where tokens wait and what to tell the user is core policy
  ([migrations.md](migrations.md)).
- **Time windows.** `startedAfter`, `startedBefore`, `endedAfter` and `endedBefore` of
  `InstanceFilter` narrow `searchInstances` and `countInstances` by when an instance started or
  ended, `createdAfter` and `createdBefore` of `IncidentFilter` narrow `searchIncidents` by when
  an incident was raised. A window holds an instant from its after bound, inclusive, up to its
  before bound, exclusive, each bound an `IsoTimestamp` to the millisecond, so windows that meet
  split time with no instant in two. A running instance never falls in an end window, and a window
  combines with the other fields as they combine with each other (AND). The C7 family sends the
  history's before bound and the incidents' after bound a millisecond early, since its engine holds
  the history's bounds inclusive and the incidents' exclusive; Camunda 8 sends `$gte` and `$lt`.
  A count in a window may be a lower bound: Camunda 8's past 10,000, which the statistics, knowing
  no window, cannot make exact, and the C7 family's with or without an incident in a scope past
  the 5,000 instances with an incident it lists, since its runtime counts a scope, never a window.
  Five read laws hold both dialects to it by instants read from the world, never a test runner's
  clock, over a scope for each other field of the filter, so a window that drops one fails.
- **Tenants in the filters.** `tenantId` of `InstanceFilter` and `IncidentFilter` narrows the
  instances and the open incidents to one tenant's processes, `null` to those of no tenant (Camunda
  7's deployed without a tenant id, Camunda 8's default tenant `<default>`), and absent spans every
  tenant; with `bpmnProcessId` it is one process across its versions, a key in one tenant. A run's
  tenant is its version's. The C7 family sends `tenantIdIn` or `withoutTenantId` to the runtime
  and the history, and keeps the incidents whose version names the tenant asked for, since its
  incident query takes no `withoutTenantId`; Camunda 8 sends `tenantId`. Two tenant laws hold both
  dialects to it over the tenant world's instances, in a window and without an incident too, which
  run after the read laws or in an engine of their own, since every engine-wide read counts them.
- **Incidents by element and type.** `elementId` of `IncidentFilter` narrows the open incidents to
  those raised at one element of the diagram, `type` to those of one type in the engine's own word
  (`failedJob` on the C7 family, `JOB_NO_RETRIES` on Camunda 8), each combined with the other
  fields (AND); a call activity holds no incident for one in an instance it called. The C7 family
  asks for the element and for its multi-instance body, which it names by an id of its own, and
  pages both as one list with a cursor per list; Camunda 8 sends `elementId` and `errorType`, and
  answers none without asking for a type that is no word of its kind (upper case, digits,
  underscores). `countIncidents` counts what the search lists: the C7 family by a walk of its
  search, since its incident count holds the copies at calling instances, a lower bound past 5,000
  incidents; Camunda 8 by the search's total, a lower bound past 10,000, which also counts an open
  incident of a version the cluster no longer answers, one its search leaves out (below).
  `getIncident` answers an open root incident as the search lists it and `undefined` for an
  unknown id, a copy or one resolved, which Camunda 8 still answers by its key. Four read laws
  hold both dialects to it over the world: by element, by type (with `IO_MAPPING_ERROR`, a word
  both take that no incident of the world has, so a cluster request that drops the type fails), a
  count equal to a walk of the search in every scope, and an incident by its id; the copy and the
  resolved case, which the world cannot name by an id, are pinned by each dialect's core over the
  engine's answers.
- **Jobs.** `searchJobs` lists an engine's open jobs (`JobSummary`: its `JobId`, its retries left,
  its instance, version and element where the engine names them, the message of its last failure,
  its creation) and `countJobs` counts them, both by a `JobFilter` of process with tenant, version,
  instance and element, as the incidents' filter narrows, and `withoutRetries` for those that ran
  out of retries, each of which has stopped and holds an open incident. What a job is stays each
  engine's own: the C7 family's job executor's (asynchronous continuations and timers, no external
  task), read by `POST /job` sorted by retries and id and `GET /job/count`, a row naming only the
  element it failed at, and an engine-wide read also holding the jobs outside any process instance,
  which name none; a cluster's every kind, open while it has no end and threw no error, without
  retries at 0 or below, so a canceled instance's job, kept at 0 retries, is none. The read world's
  two failing jobs both ran out, so three read laws hold the scopes, the place each names and a
  count equal to a walk of the search over it, jobs of equal retries by id, a tenant law holds the
  tenant over the tenant world's label runs, and two job laws over a job world of its own
  (`WORLD_JOB`: a job failed with retries left, a completed one and a canceled instance's one that
  ran out) hold `withoutRetries` in each scope and engine-wide, search and count, and that ended
  jobs are listed and counted nowhere. A harness seeds the job world after the read laws and, on the
  C7 family, before the command world, whose retries and bulk operations make jobs of their own.
- **Open user tasks.** `searchOpenTasks` lists an engine's user tasks that have not ended
  (`OpenTask`: its `TaskId`, its creation, its instance, version and element where the engine names
  them, the element's name as the task carries it, its assignee, due and follow-up dates and
  priority) and `countOpenTasks` counts them, both by a `TaskFilter` of process with tenant,
  version, instance and element, as the jobs' filter narrows, oldest first. The C7 family reads its
  task query (`POST /task` sorted by creation and then by id, active and suspended tasks alike) and
  `GET /task/count`, an element alone by a walk of its tasks, a lower bound past 5,000; an
  engine-wide read also holds the tasks outside any process instance (a standalone or a case task),
  which name none. A cluster searches its Camunda user tasks in the six states of a task not yet
  ended, sorted by creation alone, so tasks of one instant come in its order, and counts by the
  search's total plus its open job-worker user tasks (one jobs count of the type
  `io.camunda.zeebe:userTask`), a lower bound past 10,000 where either stops; a search of a scope
  holding one is a part (`part`), since it cannot list them. Four read laws hold both dialects to
  it over the world, whose open tasks are ORD-1001's and ORD-2001's at the review: the scopes, the
  place each names (that of the instance's user task wait), a count equal to a walk of the search,
  oldest first, and a listing the engine reads whole naming no page a part. A tenant law holds the
  tenant over the tenant world's claim, `pulse-claim` in `pulse-north`, whose one instance waits at
  its user task; the read laws run before the C7 family's command world, which puts more tokens at
  the review.
- **An instance's own variables.** `getInstanceVariables` reads the variables of an instance's
  own scope, never one local to an element, running or ended: the C7 family's runtime map of the
  process scope beside the runtime's instance while it runs (the map answers any execution's id,
  the instance GET a process instance's alone) and its history's rows of that scope beside the
  history's record once it ended, every value whole; a cluster's variable search by the instance's
  key as the scope. With a name it answers that one alone and whole, none for a name the scope
  lacks, and `undefined` for an instance the engine does not know. An engine at history level
  ACTIVITY keeps an ended instance and none of its variables, so there they fail as `unsupported`,
  never as none. Four read laws, named `variables: an instance's own …`, hold both dialects to it
  over the world: the running instances' own variables, each once and whole, ended ORD-1003's, by
  name too, each of ORD-1002's by its name as its list holds it with none for an unknown name, the
  local variable's or another instance's, and an unknown instance. The world's values fit a
  cluster's preview, so each adapter's engine suite holds the long value (below), and the C7
  adapter's `c7-own-variables.engine.test.ts` runs the three laws of running and unknown instances
  at history level ACTIVITY and holds an execution's id and the ended instance there.
- **Instances by id.** `InstanceFilter.instanceIds` narrows `searchInstances` and
  `countInstances` to at most 1000 ids, combined with the other fields (version,
  lifecycle): ids of another version than `definitionId` are not found. An empty list
  finds and counts nothing, and so does a list of values no engine of the dialect assigns
  (Camunda 7's `isEngineId`, Camunda 8's keys), which are dropped before a request leaves, so a
  text the web app's search tries as an id reaches no engine as one. The core re-reads a selection before a bulk
  write and reconciles a finished bulk operation with it.
- **Truncation is explicit.** Details in an instance detail may be truncated and say
  so; `getIncidentDetails` never is. The core shows a root cause only of complete
  details.
- **Details name their root cause.** `IncidentDetails.rootCause` is one line out of the
  text (for a stack trace its last cause, short class name, at most 300 characters) and
  `rootCauseLine` the line of the text a viewer opens at, none without a "Caused by:" line.
  The adapter delivers both, through the contract's one rule for every dialect,
  `RootCauses.of` and `RootCauses.lineOf` (which c7-core applies for the CLI and the MCP
  server too); the law
  "incidents: details name their root cause in one line and point at a line of their
  text" holds every adapter to it.
- **An incident has one cause, an engine one verdict.** `IncidentCauses.of` names an incident's
  element, its type in the engine's own word and the signature of its message, joined in one
  key; `Verdicts.of` judges an engine `ok`, `warning` or `critical` over its open root incidents
  and the largest cause among them, by thresholds. The runtime view uses neither yet; c7-core
  applies both for the CLI and the MCP server. The two `verdict:` laws judge the world over
  every adapter's reads by them. The law "incidents: the world's two incidents, one at each
  failing element, carry one and the same type" holds that two incidents that failed alike
  share their type, so a type that carries a value that differs from incident to incident, such
  as its id or key, fails it; which word names the type, and that the message reaches the cause,
  each dialect's own tests pin.
- **A whole number holds 64 bits.** `ValueKinds.isWholeNumber` says whether a value is an
  integer from `ValueKinds.WHOLE_NUMBER_MIN` to `ValueKinds.WHOLE_NUMBER_MAX`
  (-9223372036854775808 to 9223372036854775807), exactly on its digits, never through a
  rounded `Number`. The runtime view refuses a whole number beyond that before it asks
  ([writes.md](writes.md)), so no adapter of any engine receives one from the editor hosts
  as the value of a whole-number variable or of one that holds null (owner decision
  2026-11-10); a Double or a Json variable still takes such digits, and a number in a variable
  condition is a filter, not a write. The rule judges the value, not its spelling: an optional
  minus and ASCII digits, as `ofJson` reads an integer, so leading zeros count for nothing
  (`007` is 7). A dialect that cannot send such a spelling refuses it itself: the C7 adapter
  refuses a leading zero before sending, for a whole-number variable after the dialog.
- **A number holds a double.** `ValueKinds.isFiniteNumber` says whether a value is a JSON
  number a double holds, decided on its text: an integer or a decimal as `ofJson` reads one
  (exponents included), whose `Number()` is finite, the reading of the C7 adapter and c7-core.
  So the largest double (`1.7976931348623157e308`), its negative, a subnormal and a number that
  underflows to 0 are numbers a double holds, and so is one that rounds to the largest double
  (`1.7976931348623158e308`): the range is that of a double once rounded, not of the digits;
  `1.8e308`, `-1e400` and 400 digits with `.5` are not. The runtime view refuses a number
  beyond that before it asks ([writes.md](writes.md)), so no adapter of any engine receives one
  from the editor hosts as the value of a Double variable or of one that holds null (owner
  decision 2026-11-11); a Json variable still takes it as JSON text, a number inside JSON is no
  such value, and the CLI still writes a decimal beyond that range as text (c7-core's
  `autoTypedValue`), as the C7 adapter would for a variable without a type. A test of the C7
  adapter holds its reading of a variable without a type and of a Double variable to
  `isWholeNumber` and `isFiniteNumber`.

### What a Camunda 8 cluster answers

The C8 adapter (`packages/connectors/c8/c8-adapter`, [c8-adapter.md](c8-adapter.md)) answers the
contract's reads, through the Orchestration Cluster REST API from 8.9 on, and three write ports:

- **The retry, the variable change and the cancel.** `commands` answers `IncidentRetries`,
  `VariableChanges` and `InstanceCancellations` where the connection says the profile writes
  (`readOnly: false`) and nothing elsewhere; the runtime view offers the first two, since its
  panels cancel in bulk, which a cluster does not take, and no other write on a Camunda 8 engine;
  `cli` answers `undefined`, no `pulse` command.
- **No migration planning.** `proposeMigration?` and `checkMigration?` are absent, as a pair; no
  bulk operation starts, so `getBulkOperation` answers `undefined` and `getBulkFailures` `[]`.
- **Refused conditions.** `refusedVariableConditions?()` names `ordering` and `date`: the cluster
  compares variable values as text.
- **Counts that stop.** A search counts up to 10,000 on Elasticsearch; above that a count is
  exact only where the cluster's statistics give it (running instances of the engine, a process
  or a version) and `{ count: 10000, atLeast: true }` otherwise; a process's or a version's open
  incidents, which no statistic gives, then read `incidents: 10000, incidentsAtLeast: true`.
- **An incident count beyond its search.** `countIncidents` is the incident search's total, which
  counts an open incident of a version the cluster no longer answers, while `searchIncidents`
  leaves it out, since the contract's incident names its version. Whether a cluster keeps such an
  incident open is still unknown (A1 of #767) and the world holds none, so the count law holds.
  Slice C7 of #767, the first to show this count, shows it only beside rows that are cut (a cause
  past its scan of 1,000, an activity's first page with more, which also counts an undivided
  container's own) and counts whole rows themselves, so such an incident can raise a count past
  what a list reaches, never make a whole list's count disagree with its rows. A cause's total or
  an activity's first page counted no greater than the cut rows, read a moment after them, lags
  behind them and shows as their lower bound, the rows and one more. The cause's last hour, which
  a cut scan bounds by its rows alone, still shows as read (an open point of C7).
- **Jobs of every kind.** `searchJobs` and `countJobs` read `POST /jobs/search`: a task's job, a
  listener's, an ad-hoc sub-process's and a job-worker user task's alike. A count past 10,000 on
  Elasticsearch is a lower bound, and it counts a job of a version the cluster no longer answers,
  which the search leaves out, as the incident count does. On 8.9 with Elasticsearch or OpenSearch
  the exporter clears the element of a job it writes failed in the batch that created it, so such a
  job names none and an element's search and count miss it, a lower bound its caller marks; the
  seeds of the read and job worlds fail a job only once its created row shows its element.
- **User tasks of two kinds.** `searchOpenTasks` and `countOpenTasks` read
  `POST /user-tasks/search` in the six open states an instance's waits ask for. It lists no
  job-worker user task, which runs as a job of the type `io.camunda.zeebe:userTask`, so the count
  adds those open in the scope by one jobs count, and where the scope holds one every page of the
  search is a part (`part`), its count beyond a walk of it; an instance waits at one as at a user
  task, its assignee and due date from its job's headers (#841, U2). On 8.10 a client without the
  `READ_USER_TASK` grant reads fewer tasks or none, never a refusal. A count past 10,000 on
  Elasticsearch is a lower bound.
- **A long value listed cut.** The secondary storage keeps a preview of any value past its own
  setting (8,191 characters by default, 4,000 on Oracle), an object's too, so
  `getInstanceVariables` lists such a variable `truncated` with the preview as its value and reads
  it whole by its name (`truncateValues=false`). The C8 adapter's engine suite holds both on 8.9
  and 8.10 with a string and an object twice that long, and the C7 adapter's reads a value as long
  whole both ways.
- **Error messages.** `IncidentDetails` is the incident's error message as the worker or the
  engine wrote it (`kind: "errorMessage"`), with its root cause by `RootCauses`.
- **Undivided rows.** A container's statistics row keeps the cluster's counts and is `undivided`
  when the search for its own incidents stops counting, and so is every row with an incident of a
  version whose diagram is missing or too long to read (Statistics are disjoint, above).
- **Late reads.** Its searches lag behind the cluster's state by up to a few seconds, which the
  live updates already allow for ([live-updates.md](live-updates.md)).

### Conformance kit

```mermaid
flowchart LR
  kit[ConformanceKit: 83 read laws, 17 command laws in a set per write port]
  kit --> fake[FakeEngine in memory]
  kit --> c7[C7Adapter on Operaton and CIB seven in containers]
  kit --> mcp[C7Runtime over the MCP server's SDK wire, same engines, read laws]
  saboteurs[Saboteurs: broken runtimes] -- each must fail its law --> kit
```

`@miragon/pulse-engine-core/testing` (`packages/connectors/engine/engine-core/src/testing/conformance`)
holds 83 read laws and 17 command laws as executable cases, beside the tenant and job laws,
modelled on `@miragon/modeler-api/conformance`:
`new ConformanceKit(test).registerRuntimeLaws(prepare)` and `.registerCommandLaws(prepare)`
(every write port's laws, or one port's alone through `.registerIncidentRetryLaws(prepare)` to
`.registerInstanceMigrationLaws(prepare)`, and the Stop of a migration operation, which the
migration and the bulk port hold together, through `.registerMigrationStopLaws(prepare)`, all of
which the C7 adapter's engine suite calls over one prepared harness) bind them to any `(name, fn)` runner and throw a `ConformanceViolation` when a law fails;
`registerRuntimeLaws(prepare, ConformanceKit.instanceLaws())` binds the instance, page and
variable laws alone, which the C7 adapter's engine suite runs once more with two instance ids per
request to the history, so its chunked reads meet them. Command laws run on
their own instances (`CMD-*`, seeded after the read laws) so that writes never change
what the read laws see: a retry closes exactly that incident; an unknown or already
closed incident is rejected; a changed variable reads back with its value, kind and
type; integers beyond 2^53 and JSON survive; an unknown or ended instance is rejected, and the
ended one's Long beyond 2^53 reads with every digit, as an integer; a
moved token waits at its target with its source and incident gone and the instance
running (skip from a failed async task); a token moved onto its own element runs it
again with the old run canceled (re-run); a move in an unknown or ended instance, without
a reason, from an element without a token or with two tokens is rejected and leaves both
tokens in place. Four
bulk laws (`laws/bulk-laws.ts`) follow: cancelling 50 instances ends exactly those (a
neighbour keeps running), the operation ends with `completed ≤ total` and nothing failed;
an instance that already ended and an unknown id are left alone and not counted as
failed; a stopped operation (read once before the Stop, so that the fake has worked
part of it off) no longer reads `running` and then cancels nothing more, while the
instances it did not reach still run; an unknown operation reads `undefined`
and stopping it is rejected. The read law `instances: filter by up to 1000 instance ids`
finds and counts exactly two known ids among 1000, combines the ids with the lifecycle
and with a `definitionId` (an id of the other version is not found), and finds and counts
nothing for an empty list. The read law `instances: filter by the element they wait at`
also finds an instance whose token waits before an asynchronous task. `instances: the newest
come first, in the same order on every read` holds the order of a process's search and of the
whole engine's instances with an incident;
`instances: filter and flag instances with an incident` also finds a caller by an incident in
its called instance; `instances: counts agree with the search` requires exact counts, over the
whole engine too (the world's three instances with an incident, those without one, those with
one at the call activity), and
`instances: no count is below 0, in any scope, lifecycle or incident filter` counts 27 filters
(the engine, a process and a version, each lifecycle, with an incident, without one or either). The
lists a board reads have three laws more: incidents come newest first, in the same order on
every read and across pages of one; the root incidents in pages of one come once each, every
page but the last full; and so do the instances of a process with an incident and without one,
and those of the whole engine with one, whose pages of one together give the search of 50. The
variable laws read `?` in a `like` pattern as itself and hold a declared refusal to an
`unsupported` failure of the search and the count. Two read laws cover migration plans, on a
runtime that plans (and fail one that has only half the pair): the proposal from order v1 to
v2 maps `Activity_ReviewOrder` and `Activity_ChargePayment` onto themselves and checks clean,
and the check names the mapping of a user task onto a service task. Three migration laws (`laws/migration-laws.ts`,
own instances `CMD-MIG-*` on order v1) follow the bulk laws: migrating with the proposal
moves exactly the given instances to v2, at the same elements, the incident kept, a
neighbour left alone, nothing failed, kind `migrateInstances`; dropping the mapping of
Review order leaves the two instances there on v1, moves the one at Charge payment and
names non-empty reasons, only for submitted instances; ended and unknown ids are left
alone and not counted as failed, and a submit of only those is rejected. They take their plan
from `proposeMigration`, so an engine that migrates without planning fails all three, each under
its own name, and stop no operation. The migration stop law, which the migration and the bulk
port hold together, migrates the instance `CMD-MIG-31` without the mapping of Review order, so it
stays on v1 and the operation keeps a failure, then stops the operation with
`stopBulkOperation`, after which it still reads and no longer reads `running`. The fake closes the element runs of every instance it cancels and keeps a migration with failed items
running, as C7 does. The kit owns a canonical world
(an order process in two versions, a dispatch process calling a label process, five
instances with a user-task wait, a failed task, a completed instance and an incident
in a called instance, plus two sets of 50 instances waiting on order v2,
`WORLD_BULK_INSTANCES`, for the bulk laws). Each adapter's harness deploys BPMN with the same element ids
and seeds the world; the fake seeds it in memory.

**Writes may become visible later.** Every read that checks a write (the open
incidents after a retry, the variables after a change) runs in
`Ensure.eventually`. Without `writeVisibility` in its harness an engine must show
the write on the very next read (read-your-writes, as the C7 family and the fake do),
so the check runs once. An eventually consistent engine (such as Camunda 8, whose
searches lag behind its commands) declares `writeVisibility: { withinMs, wait }`: the check is
repeated every 100 ms until it holds or `withinMs` has passed. Only a
`ConformanceViolation` is repeated; an engine error fails the law at once. The kit
takes the wait between checks from the harness; the deadline uses `Date.now()`.

**Background work has its own deadline.** Read-your-writes covers the effect of a
command, not the work a bulk operation does afterwards. `writeVisibility` still holds
for the command itself (a stopped operation no longer reads `running`). How long an
engine may take to work a bulk operation off is `asyncWork: { withinMs, wait }` in the
command harness, used by the checks that wait for the end of an operation and for its
instances: 90 s for the C7 family; the fake works off ten items per
`getBulkOperation`, without a clock, and declares it too. Without `asyncWork` those
checks run once.

The kit tests itself: the fake passes every case, and a table of saboteurs (statistics
by process, incidents counted as active, incidents reported on the latest version,
leaked propagated incidents, a call without the version it starts, ignored cursor, local
timestamps, truncated details, throwing on unknown ids, per-version definition lists, raw
errors, missing kinds, flattened scopes, counts that ignore the element and the business
key, a business key that matches every key it begins, every key it is a part of, every key
that is a part of it or every key it matches as a pattern with wildcards, counts without an incident that include those with one, a count without an incident that
subtracts more than it holds (below 0), variable conditions that are
ignored by the search or the count, one condition instead of all, numbers compared as
text, `%`, `_` or `?` read as wildcards, not equals finding instances without the variable,
task-local variables left out, ended instances left out, an empty list that finds
nothing, the oldest instances first, another order on each read, the oldest incidents first,
another incident order on each read, pages of one that list the oldest incident first,
instances with an incident or without one and incidents filtered after the page, an ignored
incident cursor, a last page of incidents over its limit, a caller
not flagged by the incident of its called instance, a count within the world that calls itself a lower bound,
the open root incidents counted with a call activity's copy, by a process's latest version alone,
with every version of a process at each version, as the instances with incident, or as a lower
bound within the world,
a declared refusal that answers anyway, in the search or in the count alone, a refusal without
a declaration, a declared refusal that fails with another failure or with an error that is no
`RuntimeError`; for commands: a retry that
closes everything, a silently ignored retry, values stored as text, numbers through a
double, engine failures instead of
rejections, a move that cancels without starting, a silently ignored refused move, a
move without a reason, a move that keeps its source, reads that lag behind writes
without a declared write visibility; for bulk
operations: a cancel that sends the query instead of the ids, a Stop that is
acknowledged but ignored, an ended instance that rejects the whole operation, ended
instances counted as failed, progress counted in jobs, an unknown operation as an engine
failure, stopping an unknown operation silently, background work without a declared
`asyncWork`; for migrations: a plan whose first mapping is dropped, a migration that also
sends the query, ended instances counted as failed, a migration that drops the incident
of the instances it moves, a migration that reads as a
cancellation, a failed migration without reasons, a failure that names an instance that
was not submitted; for a migration's Stop: a Stop that refuses a migration operation, one
acknowledged but ignored for it, a stopped migration operation that is forgotten; a check that
finds nothing, a problem without its mapping, a proposal
of user tasks only, an element filter that misses tokens before an asynchronous task)
each fails exactly its cases. The counts that ignore the element and the
business key fail the ids law and the exact business key's too, as does a search that ignores the
instance ids the ids law. A business key matches whole on both dialects (Camunda 7's
`processInstanceBusinessKey`, Camunda 8's `businessId`, each an equality, never Camunda 7's
`processInstanceBusinessKeyLike` or Camunda 8's `$like`), which the law
`instances: a business key matches whole, never as a part of a longer one` holds on Operaton, CIB
seven and Camunda 8, its `%`, `_`, `*` and `?` each a character of the key: the web app's search across engines (the screens' `Finder`) relies on it, and
Camunda 8 hands a called instance its caller's business id, so a search by a caller's key finds
the instances it called there too, where Camunda 7 finds the caller alone.

## Consequences

- Every adapter is proven against the same laws on a real engine
  (`*.engine.test.ts`); an architecture test fails when an adapter has none. The C7 family's reads
  are one implementation, c7-core's `C7Runtime`, which the read laws run over two wires on
  Operaton and CIB seven: the C7 adapter's and the MCP server's generated SDK through the engine
  connector's port
  (`packages/connectors/engine/engine-connector/src/lib/core-adapter/c7-runtime.engine.test.ts`).
  The laws prove the answers, not equal bytes: an integer beyond 2^53 reaches the runtime over
  the SDK as a string of its digits, which it writes as the number the adapter's wire gives, and
  no read law reads a bulk operation, which that suite reads in two cases of its own. At history
  level NONE, where the read laws do not hold, a suite of the C7 adapter pins on both images what
  the instance search, its count and the other reads answer
  (`packages/connectors/c7/c7-adapter/test/c7-history-none.engine.test.ts`). The C8 adapter's
  engine test runs on a Camunda 8 cluster in Testcontainers, in CI since the owner settled the
  licence question of #531 (`Engines (Camunda 8)`, [c8-adapter.md](c8-adapter.md)).
- The contract holds beyond the C7 family. During the spike a Camunda 8 adapter on the REST API
  v2 passed every law against an API mock with a read lag and was removed again to keep the
  prototype small. On a real Camunda 8 the adapter of #543 needed four neutral changes, which the
  contract carries since its first release: an instance count that may be a lower bound, the
  failure `unsupported`, the variable conditions an engine declares it refuses, and migration
  planning as an optional pair of methods. The C8 adapter answers the contract with them and
  nothing more; its element statistics above the incident search's cap say they stay undivided,
  an optional field admitted by the rule on 2026-11-30.
- Every change to the contract is a change to a published package: a new port, read model or
  law lands in `packages/connectors/engine/engine-core` with its saboteur, and the kit's
  self-tests run there (`packages/connectors/engine/engine-core/test`, 249 saboteurs, a write
  port's failing its port's laws alone and those it holds with another port). Below 1.0
  the package makes no stability promise; its laws and its fake follow the extension.
- Panel loads have fixed engine-call budgets (definition ≤ 7, three of them the scope
  counts queried in parallel with the page; instance ≤ 2 plus lazy details; both + 1
  `getCalledProcesses` when the diagram has a call activity; engine overview exactly 2,
  `listDefinitions` and `describeEngine`, and none per process or for a filter), pinned by
  tests against a call-counting fake. A bulk operation's progress poll costs one
  `getBulkOperation`, its end one `countInstances` (two for a migration: still on the
  source, now on the target) and one `getBulkFailures` when items failed. A migration tab
  loads with `listVersions`, two diagrams, the statistics, one id search, the proposal,
  one check and at most 10 searches for the instances that wait at an element; each edit
  costs one check.
