# @miragon/pulse-screens

[![npm](https://img.shields.io/npm/v/@miragon/pulse-screens?style=flat-square)](https://www.npmjs.com/package/@miragon/pulse-screens)
[![CI](https://img.shields.io/github/actions/workflow/status/Miragon/pulse/ci.yml?style=flat-square&label=ci)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-miragon.github.io%2Fpulse-335DE5?style=flat-square)](https://miragon.github.io/pulse/)

The screens of Pulse as data. Pulse shows the same engine in more than one place: the web app of
the [Pulse MCP server](https://miragon.github.io/pulse/mcp/) and the editors,
[Pulse for VS Code](https://marketplace.visualstudio.com/items?itemName=miragon-gmbh.pulse-cockpit)
and [Pulse for Orca](https://miragon.github.io/pulse/orca/). Where two of them show a screen, this
package builds its numbers once, over the engine contract, so each surface shows the same numbers
and words them in its own language. Today it holds the engine screen, every process of an engine
with its latest version, its running instances, its instances with incident and its open root
incidents; the process
screen, a process's versions with their counts, the badges of a version's diagram, its call
targets and the notice that older versions still run; the instance list, a version's instances by
scope (or the whole engine's), page by page, with the count of each scope; the incident list, an
engine's or a version's open root incidents, page by page, by instance, element, type and time,
beside the processes that hold them; the cause list, an engine's open root incidents by process and
cause, grouped from its newest open root incidents, with the sums across engines; the job list, an
engine's, a process's or a version's open
jobs, page by page, with the count of every open job and of those without retries; the task list,
an engine's, a process's, a version's, an element's or an instance's open user tasks, page by page,
with their count; and the instance
screen, an instance with its root incidents, where it waits, its path, its call
links, its head strip and the markers of its diagram.
Below 1.0: pin the exact version and update all `@miragon/pulse-*` packages together.

## What it is not

No runtime dependency, no file system, no engine of its own and no text: the main entry imports
only its own modules and holds the screens' JSON forms and the rules a surface applies to them. The
builder (`@miragon/pulse-screens/builder`) reads through the engine contract of
[`@miragon/pulse-engine-core`](https://www.npmjs.com/package/@miragon/pulse-engine-core), rolls
a version's badges and an instance's markers up onto collapsed sub-processes with `DiagramBadges`
and `CollapsedShapes` and tells whether a diagram has a call activity with `CallActivities` of
[`@miragon/pulse-board/builder`](https://www.npmjs.com/package/@miragon/pulse-board) (both
optional peers: install them next to this package to use the builder), and returns data: ids,
codes, counts, the time of its reads and what the engine names itself, never a sentence, a format
or a navigation.

## Install

```sh
npm install @miragon/pulse-screens
# with the builder, the engine contract it reads over and the board builder it rolls markers up with:
npm install @miragon/pulse-screens @miragon/pulse-engine-core @miragon/pulse-board
```

## The engine screen

```ts
import { EngineScreen, ScreenJson } from "@miragon/pulse-screens/builder"

const screen = ScreenJson.engine(await EngineScreen.read("prod-a", runtime, () => new Date()))
```

`EngineScreen.read(engine, reads, now)` takes the engine's name as the surface names it, two
reads of `ProcessRuntime` (`EngineScreenReads`: `listDefinitions` and `describeEngine`) and a clock,
which it asks once, before it reads. A surface that holds the reads already (a cache it shares with
a tree, the engine's description kept from an earlier read) hands them to `EngineScreen.of` instead.
Both return an `EngineScreenModel`:

- every process, a key in one tenant (a key deployed in two tenants is a row each, its tenant in
  `tenantId`, which a row without a tenant leaves out), with its latest version and its counts
  over every version (its running instances,
  those with incident and its open root incidents, the last a lower bound, `incidentsAtLeast`, where
  the engine stopped counting), the most instances with incident first, then the busiest, then by name in English collation (a process without a name by
  its id) and, between two of the same name, by id, so every surface lists them alike;
- the totals over every process: how many there are, how many instances run and how many have an
  incident;
- the engine's product and version, or none when the engine does not say what it is.

Honest numbers: the list of processes is the screen, so its failure is the screen's, as thrown; the
engine's description only adds to it, so its failure leaves the product out and never the rows.

`ScreenJson.engine(model)` turns the model into `EngineScreenData`, the one JSON form of the
screen: a surface that hands it on, to a webview or to a page, sends this data and maps nothing by
hand. The time of the reads is ISO text, a missing description is `null`, and of the read models it
keeps each field the form names, so `JSON.parse(JSON.stringify(data))` equals `data`.

## The process screen

```ts
import { ProcessScreen, ScreenJson } from "@miragon/pulse-screens/builder"

const model = await ProcessScreen.read(
  "prod-a",
  { bpmnProcessId, tenantId: null },
  runtime,
  () => new Date(),
)
const screen = model === undefined ? undefined : ScreenJson.process(model)
```

`ProcessScreen.read(engine, { bpmnProcessId, tenantId, definitionId, version }, reads, now)` asks
the clock once, then reads the process's versions, the key's in the tenant `tenantId` names (null
for the process without a tenant; `listVersions`), selects the one asked for (by its
definition id, else by its number, as an address names it, else the latest; the model's `selected`
says which) and reads that version's diagram (`getDiagramXml`), its element statistics
(`getElementStatistics`) and, unless `CallActivities.found` finds no call activity in a diagram it
could read, the processes it calls (`getCalledProcesses`): a diagram that could not be read, or one
too long to read, reads them. A process the engine holds no version of gives no screen (`undefined`). A
surface that holds the reads already hands them to `ProcessScreen.of` instead. Honest numbers: the
versions are the screen, so their failure is the screen's, as thrown; the diagram, the statistics
and the called processes only add to it, so a read that failed or found nothing leaves its part
out and names it in `unread` (`diagram`, `statistics`, `calledProcesses`), never a 0. The model,
and its JSON form `ProcessScreenData` (`ScreenJson.process`), hold:

- every version as the engine lists them, the latest first, with its running instances and its
  instances with incident, and the version selected;
- a badge per element of the selected version (`badges`): the tokens running there without those
  an incident at the element holds, the root incidents raised there and, apart, the incidents in
  the instances it called, which are never part of the incident count; the root incidents and the
  incidents in called instances rolled up onto every collapsed sub-process around the element, as
  a board and the instance screen roll theirs up, while a sub-process's running count stays the
  one the engine counts there; `undivided` where the engine counted an element's incidents
  together with those inside it and in the instances it called (engine-core's rule for such a
  row, and every collapsed sub-process around one): `incidents` that sum,
  `incidentsInCalledInstances` `null`, `running` a lower bound and, on a collapsed sub-process,
  `ownIncidentsAtLeast` the root incidents its divided rows hold;
- the call targets (`calls`), per call activity the version it starts in the tenant the call
  resolves in (the selected version's, which it names to `getCalledProcesses`, unless the call
  names its own) or the process the engine lacks there;
- the process's tenant (`tenantId`), and each version's, left out where the process has none, so
  the form of a process without a tenant is the form it was;
- the notice that instances still run on older versions (`olderVersionsRun`, on the latest version
  only): how many run there, how many of them have an incident, and the newest older version that
  runs, which a surface offers to show.

## The instance list

```ts
import { InstanceList, ScreenJson } from "@miragon/pulse-screens/builder"

const list = ScreenJson.instanceList(
  await InstanceList.read("prod-a", { definitionId, filter: { scope: "running" } }, runtime, now),
)
```

`InstanceList.read(engine, { definitionId, filter, after }, reads, now)` asks the clock once and
reads a page of 50 instances of the version (`searchInstances`), after the cursor `after` where it
continues a list, and, on the first page only, the counts of the scopes running, with incident and
ended (`countInstances`, three reads, which a refresh reads anew), so a later page reads no
history. The filter (`InstanceListFilterData`) takes the scope (`running`, `withIncident`,
`ended`, `all`), the element an instance is active at, the exact business key and variable
conditions, each compared as the type it names or its value implies (`VariableConditionTypes`);
`InstanceQuery.of(scope, filter)` is the engine's question it asks, its scope (`ListScope`) a
version's id, a process in its tenant (`ProcessInTenant`) or none for the whole engine. A date condition's
value is an instant with its offset (`Z` or `±hh:mm`): the surface reads its user's wall clock
into it where it knows the user's time zone (the editors' core in the host, a web page in the
browser), and the builder refuses a date without an offset with a `RangeError`, since the zone of
whatever process runs it would decide the instant. The rows and the counts
are the list, so a failure of either is the list's, as thrown. The model, and its JSON form
`InstanceListData` (`ScreenJson.instanceList`), hold the version (`definitionId`), each row's id,
state as a code, whether it has an incident, its business key and when it started, and on a list
by business key whether another instance called it (`called: true`, the model's `called`, as the
search marks its hits: Camunda 8 hands a called instance its caller's business id, so the list
holds the instances the caller called too, and counts them); the cursor of the next page, `null`
on the last; whether the engine listed a part of what matches (`part: true`, from the contract's `Page`:
Camunda 7 past the 5,000 instances with an incident it lists of a scope, its rows the newest of
that part; left out of a whole list); the counts (`null` on a later page), `all` as running and
ended together, and each scope whose count the engine stopped at as a lower bound in `atLeast`
(all with running or ended); and the kinds of variable condition the engine's dialect refuses
(`refusedVariableConditions`: `ordering`, `date` on Camunda 8), which a surface offers disabled
with its reason. A surface that reads the runtime's running instances beside the list may add the
history's gap (`historyGap`, as the search names it, `HistoryGaps.between`), as the Pulse MCP
server's model tool `engine_get_screen` does on Camunda 7; the builder leaves it out.
`InstanceList.readEngine(engine, { filter, after }, reads, now)` reads the whole engine's list
alike, without a version (the contract's `InstanceFilter` takes none), into a model of its own
(`EngineInstanceListModel`), whose JSON form `EngineInstanceListData`
(`ScreenJson.engineInstanceList`) names no version and each row's (`definition`,
`EngineInstanceRowData`), since a row of the whole engine says nothing of its process otherwise;
a version's list keeps its types and every key of its form, and a row of a list by business key
that another instance called gains `called: true`.
`InstanceList.readProcess(engine, { process, filter, after }, reads, now)` reads a process's list
across its versions alike, `process` a key in one tenant (`ProcessInTenant`: the contract's
`bpmnProcessId` and `tenantId`, null for none), into `ProcessInstanceListModel`, whose rows and
counts are the process's in its tenant across its versions; its JSON form
`ProcessInstanceListData` (`ScreenJson.processInstanceList`) is the whole engine's with the process
it lists added (`process`: its `bpmnProcessId` and its `tenantId`, left out for none). Which
process a key names where a surface asks no tenant is the surface's to say (engine-core's
`ProcessTenants`, as the process screen reads it).
`InstanceCounts.read` counts the scopes on their own, an ended count handed in kept, for a refresh
that reads no history. A surface that shows a later page after the rows it shows takes
`InstanceRows.appended(shown, more)` of the main entry, which leaves out a row shown already: an
engine that pages by offset repeats the last row of a page where an instance started between two
reads, and the list shows it once.

## The incident list

```ts
import { IncidentList, ScreenJson } from "@miragon/pulse-screens/builder"

const list = ScreenJson.incidentList(await IncidentList.read("prod-a", {}, runtime, now))
```

`IncidentList.read(engine, { definitionId, process, filter, after }, reads, now)` asks the clock
once and reads a page of 50 open root incidents (`searchIncidents`) of the whole engine, of one
version with `definitionId` or of a process across its versions in its tenant with `process`
(`ProcessInTenant`, the contract's `bpmnProcessId` and `tenantId`), narrowed by `filter`
(`IncidentListFilter`, the contract's `instanceId`, `elementId`, `type`, `createdAfter` and
`createdBefore`, each of them where it is given), after the cursor `after` where it continues a
list, newest first as the contract lists them; and, on the whole engine's first page without a
filter alone (`IncidentList.readsProcesses`), the engine's processes (`listDefinitions`), whose
counts no filter narrows. The rows and the processes are the list, so a failure of either is the
list's, as thrown. A surface that holds the reads already (a list of processes it keeps for its
engine screen) reads the page alone with `IncidentList.page(reads, scope, after, filter)`, its
scope a `ListScope` as the instance list's, and hands both to `IncidentList.of`. Incidents are open root incidents, as
every screen counts them: each dialect's search lists an incident where it was raised and never
its copy at a calling instance's call activity, so a caller that waits for one is no row. The
model, and its JSON form `IncidentListData` (`ScreenJson.incidentList`), hold:

- the version (`definitionId`), left out of the whole engine's list and a process's;
- the process across its versions (`process`: its `bpmnProcessId` and its `tenantId`, left out for
  none), on a process's list alone;
- the processes that hold an open root incident (`processes`, the engine screen's rows: a key in
  one tenant with its latest version, its running instances, those with incident and its open root
  incidents, a lower bound in `incidentsAtLeast` where the engine stopped counting), the most
  incidents first and then in the engine screen's order, and their sum (`totals`: how many
  processes, how many incidents, `incidentsAtLeast` where one of them is a lower bound), counted by
  the engine per process and never from the rows; both `null` on a version's list and a
  process's (their counts are the process screen's), on a filtered page and on a later page;
- each row's id, its instance, its version, the element it was raised at, the engine's type and
  message, when it was raised and, where the engine names them, its retries left and its job;
- the cursor of the next page, `null` on the last, and whether the engine listed a part of what
  matches (`part: true`, from the contract's `Page`; left out of a whole list).

## The cause list

```ts
import { CauseList, ScreenJson } from "@miragon/pulse-screens/builder"

const causes = ScreenJson.causeList(await CauseList.read("prod-a", { limit: 2_000 }, reads, now))
```

`CauseList.read(engine, { limit, filter, after, unread }, reads, now)` asks the clock once and groups
an engine's open root incidents by process and cause, the incident screen of D10's point 11 in
`apps/vscode/docs/adr/ui-foundation.md`. It reads through a port of its own (`CauseListReads`):
the engine's processes with their counts (`listDefinitions`), its newest open root incidents the
filter finds, newest first, up to `limit` (`newestIncidents(filter, limit)`, which answers the
incidents read and whether the read stopped, `truncated`: a surface walks the contract's
`searchIncidents` to the depth it sets) and, where the filter names a whole cause, the count at its
element and type (`countIncidents`). An incident read whose version the engine no longer answers
(a Camunda 8 cluster's of a deleted version, owner decision 25 of #841) has no version number
(`CauseIncident`) and counts, groups and lists as any other. The filter (`CauseFilter`) takes the
contract's
`bpmnProcessId`, `tenantId` (`null` for none, left out for every tenant), `elementId`, `type` and
`before` (its `createdBefore`), which the read is asked (`CauseList.scanFilter(request)`), and a
message's `signature` (engine-core's `IncidentCauses.signature`) and a `search`, by which no engine
filters, so the builder keeps them from the incidents read. Honest numbers: the processes and the
incidents read are the list, so a failure of either is the list's, as thrown; the count at the
element only adds to a cause, so its failure is `null`, never 0. The incidents read are a capped
read, the screens' one exception to "never a capped page or scan" (invariant 7 of the root
`CLAUDE.md`), since no engine counts by a message's signature, so the list says where it stopped:

- a group is a process (a key in one tenant) and a cause, engine-core's `IncidentCauses` key of its
  element, the engine's own word for its type and its message's signature, so no group spans two
  dialects; an incident read twice (by its id) counts once;
- a group's count is exact where the read was complete (ended before its limit, no page a part),
  else a lower bound (`countAtLeast`);
- a process heads its causes. Unnarrowed or narrowed by process and tenant, its count is the
  statistics' (`incidents`, as the engine screen shows it, a lower bound where the engine stopped
  counting), at least the incidents read of it, marked a lower bound where the read holds more, and
  a process the list lacks is a head of its own, at least its incidents read (`unlisted`), as a
  Camunda 8 cluster's status counts them. Narrowed by element, type, message or time, a head counts
  the read, as its groups do, and the totals are a lower bound wherever that read stopped, even one
  that held none;
- the last hour counts the incidents raised at most an hour before the clock, exact where the read
  was complete or reaches past the hour, else a lower bound (`lastHourAtLeast`);
- what fails now comes first: processes by their incidents in the last hour, then by their count,
  then in the engine screen's order; causes by their last hour, then by their count, then by their
  newest, then by their key, a lower bound by its number;
- a process shows 10 causes, and counts the rest (`moreCauses`); where the filter names a process,
  the answer shows 500 causes, its heads' in their order, so a key in several tenants shares them;
- the search narrows the causes by element, newest message, process key, name or tenant, and a
  cause's incidents by a part of their instance's or their own id; it never changes a head's or a
  total's incident count, narrows `moreCauses` to the causes that match, and across engines may
  make a merged cause's count a lower bound where one engine's search hid that cause.

Where the filter names element, type and signature, the list holds that cause's incidents too
(`cause`), newest first and by id at one instant, 50 a page (`CauseList.PAGE_SIZE`), with the
cursor of the next page: the
last row where more follow, else, where the read stopped, the instant of its oldest incident, else
none. A read that stopped may hold a part of its oldest instant's incidents, and an engine orders
the incidents of one instant its own way (a cluster's keys by number, Camunda 7's ids by code
unit), so the rows hold that instant back and the cursor names it whole, with no id; only a read
whose incidents all share one instant shows them, a run longer than the read. A later page
(`after`) reads the incidents alone, raised before the cursor's instant and a millisecond, or before
the filter's own `before` where that is earlier, never the processes or the count, and holds the
rows strictly after the cursor. A
surface that holds the reads already (its floors) hands them to `CauseList.of`, a later page's to
`CauseList.later`, and asks `CauseList.countsAtElement(request)` whether it counts. A surface names
what its engine holds beyond the contract's reach in `unread` (`outsideAnyProcess`, a Camunda 7
engine's failed jobs outside any instance, which the contract passes over), never summed into a
process; a cluster that lists no process to the reader and whose read holds no incident, whose
counts are unknown, it names `noProcessListed`, and the list then holds no processes, groups,
types, totals or cause. The JSON form `CauseListData` (`ScreenJson.causeList`) holds:

- the filter as asked, and the read: its limit, how many incidents it holds, whether it was complete
  and, where it stopped, the `before` that reads the older ones (`olderBefore`: a millisecond past
  its oldest incident, since a window's before bound is exclusive, so an incident raised at that
  instant comes again rather than never; `null` where the read was complete or held none);
- the processes in their order, each with its count, how many of the incidents read are its own,
  its last hour, the causes left out and, where the engine lists it, its name, running instances
  and instances with incident; their sum (`totals`);
- the groups in their order, each with its element, type, signature and key, its count, its last
  hour and its newest incident's ids, version (left out where the engine no longer answers it) and
  time, the message of that one cut at 300
  characters and its root cause where engine-core's `RootCauses` names one other than the message;
- every type read (`types`), the cause's count at its element (`atElement`, `null` where it failed),
  rows as the incident list's (a version the engine no longer answers left out) and cursor, and
  `unread`; a later page's processes, groups, types and
  totals are `null`.

## The job list

```ts
import { JobList, ScreenJson } from "@miragon/pulse-screens/builder"

const model = await JobList.read("prod-a", { scope: {}, segment: "withoutRetries" }, runtime, now)
const list = ScreenJson.jobList(model)
```

`JobList.read(engine, { scope, segment, after }, reads, now)` asks the clock once and reads a page
of 50 open jobs (`searchJobs`) of the scope, after the cursor `after` where it continues a list,
those without retries first and then by id as the contract lists them, and the counts of both
segments of that scope on every page (`countJobs`): every open job (`all`) and those without
retries (`withoutRetries`). The scope is the contract's `JobFilter` without `withoutRetries`: the
whole engine (`{}`), a process with its tenant (none for every tenant), a version, an instance or
an element. The segment decides which jobs the page lists, never what it counts, so a surface
shows both segments' counts whichever lists. The page and both counts are the list, so a failure
of any is the list's, as thrown. A surface that holds the reads already reads the page alone with
`JobList.page(reads, request)` or the counts alone with `JobList.counts(reads, scope)`, and hands
them to `JobList.of`. What a job is follows each engine (engine-core's README): Camunda 7's job
executor's jobs, a cluster's jobs of every kind. The model holds the scope and the segment, each
row as the contract gives it, both counts with `atLeast` where the engine stopped counting
(`JobList.totalOf(model)` is the listed segment's), the cursor of the next page and whether the
engine listed a part of what matches (`part`). Its JSON form `JobListData` (`ScreenJson.jobList`)
holds:

- the scope as the contract's filter names it (`scope`: `{}` for the whole engine, a process's
  `bpmnProcessId` with its `tenantId`, `null` for none and left out for every tenant, a version's
  `definitionId`, an instance's `instanceId`, an element's `elementId`) and the listed segment
  (`segment`, `all` or `withoutRetries`). The scope's `tenantId` differs from every other
  `tenantId` of version 2, a row's `definition` and the other lists' `process` among them, which
  leave it out for none: a filter left without a tenant reads every tenant, so the scope names
  none as `null`. The model's list of a process names its tenant always;
- both segments' counts (`counts`: `all` and `withoutRetries`, and `atLeast` naming each the engine
  stopped at), counted by the engine, never from the rows;
- each row's id, retries left and, where the engine names them, its instance, its version, its
  element, the message of its last failure and when it was created (a Camunda 7 job outside any
  instance names none of its place);
- the cursor of the next page, `null` on the last, and `part: true` where the engine listed a part.

## The task list

```ts
import { ScreenJson, TaskList } from "@miragon/pulse-screens/builder"

const model = await TaskList.read("prod-a", { scope: { elementId } }, runtime, now)
const list = ScreenJson.taskList(model)
```

`TaskList.read(engine, { scope, after }, reads, now)` asks the clock once and reads a page of 50
open user tasks (`searchOpenTasks`) of the scope, after the cursor `after` where it continues a
list, the oldest first as the contract lists them, and their count on every page
(`countOpenTasks`). The scope is the contract's `TaskFilter`: the whole engine (`{}`), a process
with its tenant (none for every tenant), a version, an element or an instance, each beside the
others. The page and the count are the list, so a failure of either is the list's, as thrown. A
surface that holds the count already reads the page alone with `TaskList.page(reads, request)`
and hands both to `TaskList.of`. What an open task is follows each engine (engine-core's README):
Camunda 7's tasks of its task query, a cluster's Camunda user tasks and job-worker user tasks,
which its search cannot list, so where a scope holds one the count passes what the pages list and
each page says it holds a part. The model holds the scope, each row as the contract gives it, the
count with `atLeast` where the engine stopped counting, the cursor of the next page and whether
the engine listed a part of what matches (`part`). Its JSON form `TaskListData`
(`ScreenJson.taskList`) holds:

- the scope as the contract's filter names it (`scope`, spelt as the job list's, a tenant `null`
  for none and left out for every tenant);
- the count (`totals`: `openTasks`, and `openTasksAtLeast: true` where the engine stopped
  counting), counted by the engine, never from the rows;
- each row's id and when it was created and, where the engine names them, its instance, its
  version, its element and that one's name, its assignee, its due and follow-up dates and its
  priority (a Camunda 7 task outside any instance names none of its place);
- the cursor of the next page, `null` on the last, and `part: true` where the engine listed a part:
  the rows may miss some, so a surface never offers "all" of them.

## The instance screen

```ts
import { InstanceScreen, ScreenJson } from "@miragon/pulse-screens/builder"

const model = await InstanceScreen.read("prod-a", instanceId, runtime, () => new Date())
const screen = model === undefined ? undefined : ScreenJson.instance(model)
```

`InstanceScreen.read(engine, instanceId, reads, now)` asks the clock once, then reads the
instance's detail (`getInstanceDetail`), and with it the version's diagram (`getDiagramXml`), the
processes it calls (`getCalledProcesses`, only where the diagram has a call activity or could not
be read) and, for an instance another one called, that caller
(`searchInstances` by its id, one at most). An instance the engine does not hold gives no screen
(`undefined`). A surface that holds the reads already hands them to `InstanceScreen.of` instead,
the caller `undefined` where it did not read it and `null` where its read failed or found nothing.
Honest numbers: the detail is the screen, so its failure is the screen's, as thrown; the diagram,
the called processes and the caller only add to it, so a read that failed or found nothing leaves
its part out and names it in `unread` (`diagram`, `calledProcesses`, `caller`), never a guess and
never a 0, and a caller the surface did not read is named nowhere. The model, and its JSON form
`InstanceScreenData` (`ScreenJson.instance`), hold:

- the instance as the engine gives it, and its caller, by its id, with its version, state and
  business key (`found`, `null` where the surface did not read it or its read failed or found
  nothing, which `unread` tells apart), never the call activity it was called from, which no read
  of the contract gives short of the caller's whole detail;
- the head strip as a code (`headline`): `incident` (it waits at an incident of its own: which,
  where and since when), `incidentInCalledInstance` (at the call activity that leads to the
  instance holding it, with where it lies), `incidents` (several, counted), `incidentsAtLeast`
  (where the engine cut the detail's incidents, `truncated.incidents` of the contract, any
  incident at all, at least so many, since more may lie beyond the cards; a code of its own, so a
  reader of the form's version 1 that knows only `incidents` passes over it and never reads a lower
  bound as exact), `suspended` or `ended` (completed or cancelled), with whether a suspended
  instance waits at an incident; none for a running instance without one. A cut of another list
  leaves the incidents whole: a single one still reads as where and since;
- an incident card per root incident of its tree, its own and those of the instances it called
  (`IncidentCards`): `rootIncident`, the open root incident the card shows (its id, the instance
  that holds it and that instance's version), and where it lies (`liesIn`, `null` for one of the
  instance itself), kept apart from `rootCauseLine`, the one line of its stack trace or error
  message that engine-core's `RootCauses` names as the root cause (the details' `rootCause`; the
  number of that line, where a viewer opens the text, stays the details' own), read from complete
  details only, with its source (`causeSource`: a stack trace, a worker's error where the incident
  stops a worker task, or an error message) and which text the detail read for it (`text`, `null`
  where it read none: on Camunda 7 every root incident after the first ten, whose stack trace the
  engine still holds, so a surface that shows the text reads it itself wherever the incident has a
  job, not only where `text` is set); a copy Camunda 7 raises at a call activity is never a card,
  since the contract's detail holds root incidents only;
- a row per wait state (`WaitRows`), its kind as a code and what the engine says of it (the
  assignee and a user task's task by its id with its creation and priority, the task type, the
  retries left, the message, signal or element type), and where it
  lies, named as the engine names it; where the engine names none, as at a multi-instance body, a
  wait of the instance itself takes its element's name from the diagram (`ElementNames` of
  `@miragon/pulse-board/builder`), a wait in a called instance stays unnamed;
- the path (`PathRows`): each run of an element, active, completed or cancelled, and how long an
  ended one took in milliseconds;
- the call links (`CallLinks`), per call activity: the instances it called, those with an incident
  in their tree first, else the version it starts, else the process the engine lacks; `CallLinks.of`
  answers a process's call activities too, without an instance;
- the markers of the diagram (`completed`, `waiting`, `incident`, `incidentInCalledInstance`, an
  incident or a wait in a called instance at the call activity that leads to it), the strongest per
  element where it first appears, rolled up onto every collapsed sub-process around it; the
  sequence flows an instance took are no marker of it: the editors draw them on their own, the one
  surface that does (`docs/vscode/parity.md`), and a further surface that draws them moves them
  into this builder first, read with the board builder's XML tag reader, never into a copy of its
  own;
- its variables, and which of its lists the engine cut (`cut`, by the form's names of them:
  `path`, `incidents`, `waits`, `variables`, left out where it cut none), each a lower bound on a
  surface, every other list whole, and whether it cut any (`truncated`, the form's key before
  `cut`, kept for version 1).

## What the search finds

```ts
import { Finder, ScreenJson } from "@miragon/pulse-screens/builder"

const found = ScreenJson.find(await Finder.read("prod-a", "ORD-10442", runtime, () => new Date()))
```

`Finder.read(engine, text, reads, now)` asks the clock once, then searches the engine at once for
the instance with the text as its id (`searchInstances` by `instanceIds`, one at most) and for
those with it as their exact business key (`searchInstances` by `businessKey`, up to
`Finder.MOST`, 20), running and ended, and reads whether the engine's history misses running
instances: the running instances of `listDefinitions` summed, then `countInstances({})`, in that
order, the gap where the count is the smaller and no lower bound (`HistoryGaps.between`). A text
that names nothing (empty, only spaces) is a `RangeError`, before anything is read. Both searches
are the screen, so a failure of either is the screen's; the gap only adds to it, so a read of it
that failed leaves it out, never a guess. Where there is a gap and the reads offer one beyond the
contract (`findRunning`, c7-core's C7Runtime), it reads the runtime's running instances with the
text as their id or exact business key too, which add to the hits, so its failure is the screen's;
the search's alone, no instance list reads it. Its parts read apart for a surface that keeps them
apart: `Finder.search(text, reads, now)` the two searches, `Finder.historyGap(reads)` the gap (`null`
without one; it fails as its reads fail), which reads the whole engine whatever was searched, so the
MCP server keeps it per engine for every text, `Finder.running(text, reads)` the runtime's (none
without `findRunning`). `Finder.of` builds from what a surface read. The model,
and its JSON form `FindScreenData` (`ScreenJson.find`), hold the hits (the instance with the id
first, then those with the business key as the engine lists them, newest first, the runtime's it
lacks after the history's in the engine's order, each once, `Finder.MOST` of both together at most,
those no instance called before those another one called, which a hit by the key marks, `called`: its id,
its version, its state, whether it has an open incident, its business key and when it started and
ended), whether more instances have the business key than it lists (`cut`, either side's or both's),
the history's gap (`historyGap`: how many instances run and how many the history holds, `null`
without one), whether it read the runtime's running instances for it (`searchedRuntime`) and
whether those joined the hits or hold more (`runtimeHits`, so the hits are not the newest), each
left out where not; `FindModel`'s `called`, `searchedRuntime` and `runtimeHits` are optional. A
business key matches whole on every dialect (the conformance law
`instances: a business key matches whole, never as a part of a longer one`); Camunda 8 hands a
called instance its caller's business id, so a caller's key finds the instances it called there
too, listed below it and marked.

## The forms' version

`ScreenFormat.JSON_VERSION` (2 today) is the version of the screens' JSON forms, the engine
screen's, the process screen's, the instance list's, the instance screen's, the search's, the
incident list's, the job list's and the task list's alike.
A surface that hands a form to a reader it does not ship with sends the version beside it, as the
Pulse MCP server's model tool `engine_get_screen` does (`formatVersion`), so the reader refuses a
version it does not know. A key removed or renamed, or a key or code whose meaning changes, takes
the next version; a key or code added keeps it, and a reader passes over what it does not know.
The whole engine's instance list kept version 1 when it came: it was a form of its own no reader
of version 1 had been handed (`engine_get_screen` gave none before its kind `instances`), and
every list of a version keeps its keys and their meaning; a row's `called` and a list's
`historyGap` are keys added. The incident list joined version 1 too: a form no reader of version 1
was handed before `engine_get_screen`'s kind `incidents`, which moved no key of another form.
Version 2 (#767) came
with the process screen's `undivided` badge: its `incidents` count every incident there together
and its `incidentsInCalledInstances` may be `null`. A process's lists across its versions in its
tenant (B7 of #767) kept it: an instance list of a process is the whole engine's form with the key
`process` added (`ProcessInstanceListData`, `InstanceList.readProcess`), an incident list names it
in the same key, and a list of a version or of the whole engine keeps every key it had. The job
list joined version 2 alike: no reader of version 2 was handed one before `engine_get_screen`'s
kind `jobs`, and it moved no key of another form. A user task's wait naming its task (`taskId`,
`createdAt`, `priority`, #841 U5) kept it too: keys added. So did the task list (#841 U6), which no
reader of version 2 was handed before `engine_get_screen`'s kind `tasks`, and the cause list
(#671), a form of its own added to version 2 that moved no key of another form.

## Rules for the browser

The main entry holds what a surface does with a screen's JSON form without reading the engine again:

- `ProcessFilter.apply(processes, { scope, search })` keeps the rows of a scope (`all`, or
  `withIncident`: a row with an instance with incident or an open incident of its own, as Camunda
  7's failed timer start, which no instance holds) whose name or id holds the search in any case,
  and counts both scopes over what the search leaves.
- `FleetSums.of(screens)` sums the engine screens of several engines: each engine's totals as its
  screen says them with its product and its open root incidents (its rows' summed, a lower bound
  where one of them is), each process over the engines it runs on with a cell per engine, and the
  totals over all of them. Counts only, never a rate: engines run different processes, so a rate
  summed across them measures their mix. An engine whose read failed is not among the screens it
  sums, and the surface says so in its place.
- `CauseLists.merged(lists, unread)` merges the cause lists of several engines, each its first page:
  each engine it read with its read, and each engine named in `unread`, or whose list names
  `noProcessListed`, as an entry of its own with no read and no count, never 0; the processes
  joined by key and tenant and the causes by process,
  tenant and key, each count a sum, never a rate, exact only where every engine's share is: a lower
  bound where one part is, and where an engine's share is unknown. An engine that heads the process
  but lists no such cause hides it where its read stopped or its causes listed hold fewer
  incidents than its head read (its 10 causes, a search), and its last hour where its own is a
  lower bound or more than its listed causes'. In a view narrowed past process and tenant, an
  engine whose read stopped may hold any process it heads none of, so every head and cause is a
  lower bound, its last hour too where that engine's is. Running instances and instances with
  incident are summed only where every engine that heads the process lists it, else left out. The
  order and the causes shown as one list's, the rest counted exactly where one engine holds the
  process or none hides a cause, else as a lower bound (`moreCausesAtLeast`); the time of its
  earliest answer, whether every read was complete and where reading older incidents starts
  (`olderBefore`, the latest of the reads that stopped, so no engine skips one, though one may
  read again what it held); the totals over the heads, which equal `FleetSums`' open root incidents
  over the same reads wherever no list lags behind its read.
- `CauseScope` says how far a cause list's filter narrows it, the rule its builder and the merge
  count by: whether it names a process (`namesProcess`), so it shows 500 causes and a process's
  stopped read reads older incidents, whether it narrows past process and tenant
  (`narrowsPastProcess`: an element, a type, a message or a time), so a head counts the read, and
  whether it names a cause (`namesCause`: its element, type and signature), so the list holds that
  cause's incidents. It searches as the builder does: the text trimmed and in lower case
  (`searched`), a part of a field in any case (`finds`), a process by its key, name or tenant
  (`findsProcess`), so a surface shows a process the search names though no cause of it was read.
- `CauseLists.mayBeCut(group)` says whether a group's message may be cut: the form keeps its first
  `CauseLists.MESSAGE_LENGTH` (300) characters, so a message that long may have lost its end, which
  a surface marks; a cause's rows hold their messages whole.
- `DiagramDecorations.of(screen)` gives each element of a process screen's diagram what a surface
  draws there: its counts above 0 in the order root incidents, incidents in called instances,
  running, each with the scope of the instance list it filters to, whether its outline marks a
  root incident (never for incidents in called instances alone) and its call target; an
  `undivided` badge's incidents are one count, `undivided`, of the kind of the quiet badge, its
  running count beside it a lower bound (`atLeast`) shown while it holds incidents, and an
  outline only where `ownIncidentsAtLeast` says root incidents are raised in it.
- `VariableConditionTypes.of(condition)` is the type a variable condition compares as: the type it
  names, else text for a pattern and a number for an ordering, else a number or a boolean where
  its value reads as one, else text.
- `InstanceRows.appended(shown, more)` puts a later page of an instance list after the rows shown,
  without a row shown already, in the engine's order.
- `HistoryGaps.of(version, filter, counts)` finds a history that misses instances the runtime runs
  (history level NONE, a cleanup by removal time at start): the version's running instances, which
  the runtime counts, against the instance list's count over every lifecycle, which the history
  answers, both read in that order (`runtime-contract.md`), where the list counts the version whole
  (no element, business key or variable condition) and the history did not stop counting. The
  web app's process screen shows its hint; no instance list falls back to the runtime's
  instances (the search alone does, `Finder`). `HistoryGaps.narrowed(filter)` says whether a
  filter narrows a list that way, so a surface that reads the runtime's count for the gap itself
  asks nothing for such a list, and `HistoryGaps.between(running, counted, atLeast)` is the gap
  of two counts.
- `ScreenTarget` names what a screen opens: an engine, a process of an engine, one version of a
  process (by its number and its definition id) or an instance, with one of its root incidents in
  focus where a link leads to it (an incident card's "Located in").

## Fixtures

`@miragon/pulse-screens/testing` exports `WORLD_SCREENS`, the screens the builder gives over the
fixed world of the conformance kit (`FakeWorld.seed()` in a `FakeEngine` of
`@miragon/pulse-engine-core/testing`): the engine, the instance DSP-3001 that waits at its call
activity for the incident of the instance it called, and that called instance; the process
pulse-order at its latest version (`process`) and at its version 1 (`olderVersion`), the process
pulse-dispatch (`callingProcess`), every instance of pulse-order's version 1 (`instanceList`),
what the finder finds by ORD-1003 (`find`) and by the id of the instance DSP-3001 called
(`findById`), the whole engine's open root incidents beside pulse-order and pulse-label, never
pulse-dispatch (`incidentList`), and its jobs without retries, ORD-1002's at its charge and that of
the instance DSP-3001 called at its label, the world's only open jobs (`jobList`), and its open
user tasks, ORD-1001's on pulse-order's version 1 and ORD-2001's on its version 2, both at the
review, the world's only open tasks (`taskList`).
`ScreenFigures`
reads a screen as its figures, without what an engine makes on its own (its name, ids, times, its
product, its names and words): `ScreenFigures.engine(data)` each row's id, latest version and
counts in their order, whether its incident count is a lower bound, and the totals; `ScreenFigures.instance(data)` the instance's state, its
caller's process, the head strip's code, the markers, the call links with the state of each called
instance, where each root incident and each wait lies and the ended runs of the path, each in an
order of its own, since a dialect reads in its own order, enters an element it waits before (an
asynchronous continuation on Camunda 7) only once the wait is over and names a wait's kind in its
own terms; `ScreenFigures.process(data)` the selected version, the versions with their counts in
their order, the badges, the call targets, the notices and what was not read; and
`ScreenFigures.instanceList(data)` the rows by business key, state and incident, whether more
follow and the counts, without the condition kinds a dialect refuses; `ScreenFigures.find(data)`
each hit's business key, process, version, state, incident and whether it ended, whether the list
was cut and the history's gap (`find`: ORD-1003 by its business key; `findById`: the instance
DSP-3001 called, by its id); `ScreenFigures.incidentList(data)` the processes with their counts in
their order, their sum, each row's process, version and element in an order of its own and whether
more follow, without the engine's type and message; `ScreenFigures.jobList(data)` the segment,
both counts, each row's process, version, element and retries in an order of its own and whether
more follow, without ids, times and messages; `ScreenFigures.taskList(data)` the count, each
row's process, version and element in an order of its own, whether more follow and whether the
page holds a part, without ids, times, assignees and priorities. The numbers tests of every surface compare the screens a dialect's recorded answers
give (`C7_SCREEN_ENGINE` of `@miragon/pulse-c7-core/testing`, `C8_SCREEN_ENGINE` of
`@miragon/pulse-c8-core/testing`) with these figures, so one rule decides what counts as the same
numbers; the incident list's, which reads what a board reads, compares the recorded board engines'
(`C7_BOARD_ENGINE`, `C8_BOARD_ENGINE`), and the job list's, held to the cockpit's jobs, the
recorded status answers of both (`C7_STATUS_SCREENS`, `C8_STATUS_ENGINE`), the cluster's to these
figures too, and so is the task list's, held there to the instance screens' user task waits and to
the process screen's running tokens at the task.

## Entries

| Entry                            | Holds                                                                                                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@miragon/pulse-screens`         | `ProcessFilter`, `FleetSums`, `CauseLists`, `CauseScope`, `DiagramDecorations`, `VariableConditionTypes`, `InstanceRows`, `HistoryGaps`, `ScreenFormat` and the types of the screens' JSON forms, their codes and `ScreenTarget`      |
| `@miragon/pulse-screens/builder` | `EngineScreen`, `ProcessScreen`, `InstanceList`, `InstanceCounts`, `InstanceQuery`, `InstanceScreen`, `Finder`, `IncidentList`, `CauseList`, `JobList`, `TaskList`, `CallLinks`, `ScreenJson` and the types of their models and reads |
| `@miragon/pulse-screens/testing` | `WORLD_SCREENS`, the screens of the conformance kit's fixed world, and `ScreenFigures`                                                                                                                                                |

## Stability

Below 1.0 the screens have no stability promise beyond the release train: a change of a JSON form
or of a rule is a breaking change and says so in its changelog entry (the version rule above). The
builder takes the `@miragon/pulse-engine-core` and `@miragon/pulse-board` of the same release.

## Who uses it

Pulse for VS Code and Pulse for Orca: the runtime view they share builds its engine panel with
`EngineScreen` and `ProcessFilter`, its definition panel with `ProcessScreen` and its instance list
with `InstanceList`, `InstanceCounts` and `InstanceQuery`, and its instance panel with
`InstanceScreen`, whose JSON forms it words in English, and opens a call activity's target with
`CallLinks`; its webview renders the
engine's process list with the building blocks of [`@miragon/pulse-blocks`](https://www.npmjs.com/package/@miragon/pulse-blocks)
(`ProcessTable`, `ListFilterBar`), which read the main entry: the screen's JSON form and
`ProcessFilter`, which they apply in the browser where a surface holds the whole list; and its
instance view with the instance's blocks (`InstanceFacts`, `HeadlineStrip`, `IncidentCard`,
`WaitingTable`, `HistoryTable`, `VariablesTable`, `MarkerLegend`) over the instance screen's
JSON form, which name the targets they open by `ScreenTarget`. The Pulse
MCP server: its engine module
([`@miragon/pulse-engine-connector`](https://www.npmjs.com/package/@miragon/pulse-engine-connector))
builds the engine screen with `EngineScreen` and `ScreenJson` behind its app-only feed
`engine_screen_processes_data`, the process screen with `ProcessScreen` behind
`engine_screen_process_data`, the instance list with `InstanceList` behind
`engine_screen_instances_data`, the instance screen with `InstanceScreen` behind
`engine_screen_instance_data` and what the search finds on an engine with `Finder` behind
`engine_screen_find_data`, which the server's web app renders with the same blocks, and an
engine's or a version's open root incidents with `IncidentList` behind `engine_screen_incidents_data`
its open jobs with `JobList` behind `engine_screen_jobs_data`, its open user tasks with
`TaskList` behind `engine_screen_tasks_data` and its open root incidents by process and cause with
`CauseList` behind `engine_screen_causes_data`, which no page of it reads yet (the engine, process
and instance screens, the instance list, the search, the incident, job, task and cause lists reach
a page outside the web app too, with their version, through the model tool
`engine_get_screen`), and a Camunda 8 cluster's jobs with `JobList` in the cockpit's jobs view,
naming
the screen's JSON form by type alone and applying its rules through the blocks
(`useDiagramDecorations`, `useInstanceRows`, `MissingHistoryNotice` over `HistoryGaps`,
`FindResults` and `FindHistoryNotice` over the find screen).

No page reads the cause list or `CauseLists` yet.

## Help and feedback

- **Documentation:** the Pulse servers, editors and modules are explained at
  [miragon.github.io/pulse](https://miragon.github.io/pulse/).
- **Bugs and ideas:** found a bug or missing something?
  [Open an issue](https://github.com/Miragon/pulse/issues).

## Contributing

How to build, test and change Pulse is in
[CONTRIBUTING.md](https://github.com/Miragon/pulse/blob/main/CONTRIBUTING.md). Two rules hold this
package on top of the repository's.

### Mutation testing

The format and the builder are mutation-tested every night in the repository (StrykerJS over
`src/format` and `src/builder` without the tests and the builder's barrel, against the package's
own tests; owner decision 2026-11-19). The builder decides the numbers of the screens two surfaces
share, so a surviving mutant is a wrong number on both. Locally:
`pnpm --fail-if-no-match --filter @miragon/pulse-screens exec stryker run`.

### Style

The house rules of Pulse for VS Code, as in `@miragon/pulse-board`: classes, not module functions,
no comments, complexity 10, 300 lines per file (400 for a test file), 60 per function, no engine
word such as a vendor's name anywhere in it. The repository's ESLint config holds the package to
them.

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## Licence

[MIT](LICENSE)
