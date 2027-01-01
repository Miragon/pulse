# @miragon/pulse-engine-core

[![npm](https://img.shields.io/npm/v/@miragon/pulse-engine-core)](https://www.npmjs.com/package/@miragon/pulse-engine-core)
[![CI](https://github.com/Miragon/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Miragon/pulse)](LICENSE)

The neutral core of Pulse's engine family: the contract of the engine dialects, the shared
language of the dialects Pulse speaks. Camunda 7 family engines (Operaton, CIB seven, Camunda 7)
and Camunda 8 hold the same runtime data, named, numbered and paged differently. This package
fixes the questions Pulse asks a process engine and the words of the answers, in Pulse's own
vocabulary: process, version, instance and element ids, read models, queries, bulk operations,
migration plans and one error. Both dialects answer the reads with an implementation of their own,
and the conformance kit proves that they mean the same thing, the tenants of a process too, and so
do both answer the retry of an incident, the change of a variable and the cancel of a root instance; the other writes, the bulk operations and the migration
plans, answered by Camunda 7 alone, stand here ahead of that rule, as [the admission rule](#the-admission-rule) lists. Below 1.0: pin the exact version
and update all `@miragon/pulse-*` packages together.

The engine family is the neutral layer above the dialects: its module, the MCP server's engine
module, serves every dialect, and this package is its core. A dialect (Camunda 7 REST, and
Camunda 8's REST API) is a family of its own whose core or adapter implements this contract,
Camunda 8's its reads, the retry of an incident, the change of a variable and the cancel of a root
instance.

## Install

```sh
npm install @miragon/pulse-engine-core
```

It has no runtime dependency and no peers.

## Minimal example

Prove that your implementation of the ports means what the contract says:

```ts
import { ConformanceKit } from "@miragon/pulse-engine-core/testing"
import { test } from "vitest"

const kit = new ConformanceKit(test)
kit.registerRuntimeLaws(async () => ({
  runtime: myRuntime,
  unreachableRuntime: myRuntimeAt("http://127.0.0.1:9"),
  world: await seedWorld(myEngine),
}))
kit.registerCommandLaws(async () => ({
  runtime: myRuntime,
  commands: myCommands,
  world: await seedCommandWorld(myEngine),
}))
kit.registerTenantLaws(async () => ({
  runtime: myRuntime,
  world: await seededWorld,
  tenantWorld: await seedTenantWorld(myEngine),
}))
kit.registerJobLaws(async () => ({
  runtime: myRuntime,
  world: await seededWorld,
  jobWorld: await seedJobWorld(myEngine),
}))
```

The kit binds every law to any `(name, fn)` runner and throws an `Error` naming the law and what
it found when one fails. Your harness deploys diagrams with the world's element ids into your engine,
the review assigned to `WORLD_TASK_ASSIGNEE`, and seeds the world's instances; the fake seeds it in
memory. An engine whose reads lag behind its writes
declares `writeVisibility`, one whose bulk work runs in the background `asyncWork`. The tenant
laws read the tenant world beside the read world: the world's keys deployed in two tenants
(`WORLD_TENANT_DEPLOYMENTS`) beside a process of its own in `pulse-north`, `pulse-claim`, whose
one user task checks a claim (`WORLD_TENANT_CLAIM`), a label failing on each of their label
versions (`WORLD_TENANT_INSTANCES`: one in `pulse-north`, one on each version in `pulse-south`,
each with its open incident, all three failed at the label's task with one text) and a claim
waiting at its check (`WORLD_TENANT_WAITING`), which your
harness seeds after the read laws ran or into an engine of its own, since the read laws that read
every incident, job without retries or open task of the engine and the read world's other readers
(a recorded board, the screens) count them. The job laws read the job
world beside the read world: one version of `pulse-invoice` whose one task runs as a job
(`WORLD_JOB`) and an instance per outcome of it (`WORLD_JOB_INSTANCES`): a job failed with retries
left, a completed job, and a job run out of retries whose instance was canceled then, which your
harness seeds after the read laws ran and, where it runs the command laws too, before them, whose
writes fail and retry jobs of their own. `registerCommandLaws` registers the laws of every write
port; an implementation that answers some ports registers each port's laws alone, over the commands
of that port (`registerIncidentRetryLaws`, `registerVariableChangeLaws`, `registerTokenMoveLaws`,
`registerBulkCancellationLaws`, `registerInstanceMigrationLaws`), sharing one prepared harness if
it likes, and where it answers the migration and the bulk port both, the law they hold together,
that the bulk Stop halts a migration operation (`registerMigrationStopLaws`). The cancel of one
root instance, `InstanceCancellations` (#842 S8), stands beside those ports and outside
`ProcessCommands`: `registerInstanceCancellationLaws` registers its laws alone, over a world of its
own (`InstanceCancelWorld`: `CMD-CANCEL`, which fails at its charge, `CMD-CALLER` and
`CMD-CHAIN`, which each wait in the label they called, and `CMD-DONE`, which ended at once, of
`WORLD_CANCEL_INSTANCES`, and an unknown instance), and `registerCommandLaws` leaves them out. A
cancelled root reads terminated with its open incidents closed, the instances it called terminated
with it, a called instance is refused with its root's id in the words, and
an unknown or ended instance or a blank reason is rejected; the reason is required on every
dialect, though a cluster keeps it nowhere (W11 (a)). The retry laws read
the command world's retry part alone (`IncidentRetryWorld`: `CMD-RETRY`, `CMD-TWICE` and `CMD-KEEP`
of `WORLD_RETRY_INSTANCES`, each failing at its charge, and an unknown incident), and the variable
laws its variable part alone (`VariableChangeWorld`: `CMD-EDIT`, which waits, and `CMD-ENDED` of
`WORLD_VARIABLE_INSTANCES`, which ended holding a Long beyond 2^53, a world value of its own
(`{ long }`, its digits, which a seeder sends digit for digit), and an unknown instance), so a
harness that answers only one of those ports seeds only its part, after the read laws ran. The read
of that Long, every digit and of kind `integer`, comes with the variable change laws
(`variableEndedLossless`, #919): the law has its change refused first, since every law of a write
port calls its port, so a harness that answers no `VariableChanges`, or registers a subset without
it, reads no ended instance's Long. `registerVariableChangeLaws` takes a subset of
its laws as a second argument, as `registerRuntimeLaws` does; a subset admits nothing by the
admission rule, which counts a set only where a dialect registers it whole. The kit proves itself:
253 saboteurs, each the fake with one flaw, fail exactly their laws, a write port's saboteur only
its port's and those it holds with another port (the package's `test/`).

## What it provides

- **`.`:** the read port `ProcessRuntime` (24 methods, from `describeEngine` to `checkMigration?`,
  three of them optional); a write port per meaning, each admitted by laws of its own (#842 S2):
  `IncidentRetries` (retry an incident) and `VariableChanges` (set a variable), which both
  dialects answer since #842 S4 and S9, `InstanceCancellations` (cancel a root instance, with a
  reason), which both answer since S8 and no `ProcessCommands` holds, and `TokenMoves` (move a
  token), `BulkCancellations` (cancel
  instances in bulk, stop a bulk operation) and `InstanceMigrations` (migrate instances in bulk),
  Camunda 7's alone, as the admission rule's table lists; and `ProcessCommands`, their intersection, the six writes of an engine that answers
  every port; the branded ids
  (`InstanceId("…")`, `DefinitionId`, `BpmnProcessId`, `TenantId`, `ElementId` and more); the
  read models, every one that names a version or a process key with its tenant (`tenantId`, null
  for none, never `""` or a default id: a process is a key in one tenant, owner decision of
  2026-11-26, so `listVersions` takes the key and the tenant and `getCalledProcesses` the calling
  version's id and tenant, `CallingVersion`); the read models
  (`DefinitionSummary` and `VersionSummary` with their counts of running instances, instances with
  an incident and open root incidents, `InstanceSummary`, `InstanceDetail`, `Incident`,
  `JobSummary`, `OpenTask`, `ElementStatistics` with its `undivided`, `Variable` …), the queries
  (`InstanceFilter` and `IncidentFilter` with their time windows and their tenant, the incidents'
  element and type, `JobFilter`, `TaskFilter`, `VariableCondition`, `PageRequest`, `Page` with its
  `part`, `InstanceCount`, `IncidentCount`, `JobCount` and `TaskCount`), bulk operations and migration plans; `RuntimeError` with its closed `RuntimeFailure`, and `FailingRuntime`, a runtime that
  refuses every call with one error; the rules `ValueKinds` (the kind of a JSON value, with
  `isWholeNumber` whether it is a whole number of 64 bits, from `WHOLE_NUMBER_MIN` to
  `WHOLE_NUMBER_MAX`, exact on its digits, and with `isFiniteNumber` whether it is a number a
  double holds, decided on its text: `Number()` of it is finite),
  `MoveReasons` (when a reason for a token move is valid) and `RootCauses`, the root cause of a
  failure text in every dialect: `of` takes the last `Caused by:` line of a stack trace, else its
  first non-blank line, a leading class name shortened to its simple name, in one line of at most
  300 characters; `lineOf` is the line a viewer opens the text at, none without a `Caused by:`
  line; `IncidentCauses`, the cause of an incident in every dialect: `of` names its element, its
  type in the engine's own word (`failedJob` on Camunda 7, `JOB_NO_RETRIES` on Camunda 8, so no
  cause spans two dialects) and the `signature` of its message, joined in one `key`, where the
  signature is the message lowercased, whitespace runs as one space, UUIDs and hex runs of 16 or
  more characters that stand as a word as `<id>` (a run glued to a letter from g to z or to an
  underscore stays, such as a JVM lambda's address `0x0000000801234567`), quoted values as `'<v>'`
  and `"<v>"`, whole numbers as `<n>`, trimmed and cut at 160 characters (`SIGNATURE_LENGTH`);
  `Verdicts`, the live verdict's incident half: `of` judges an engine `critical` from
  `criticalIncidents` open root incidents, from `criticalClusterSize` of one cause (`largestCause`,
  the first one seen on a tie) or with a critical finding the caller adds (`incidentsAtThreshold` is
  the incident rule alone), `warning` with any open root incident or finding, else `ok`, by the
  caller's thresholds or `DEFAULT_THRESHOLDS` (50 and 25); a lower bound never judges `critical`
  where the exact count would not, and `ok` says no open root incident was read, as far as the
  engine has made its answers readable (Camunda 8's are what its exporter wrote); and
  `ProcessTenants`, the process a key names without a tenant on every surface: the key's process
  without a tenant where the key has a version without one, else its first tenant in the order of
  the tenant ids by code unit (`summaryOf` among a list's processes, `tenantOf` among the tenants a
  key's versions name, `versionsOf` with its versions over `listVersions` and `listDefinitions`,
  given a version's id the tenant that holds it).
- **`./testing`:** the conformance kit (`ConformanceKit` with 83 read laws, 17 command laws, a
  set per write port, 2 incident retry, 4 variable change, 3 token move, 4 bulk cancellation and 3
  instance migration laws, and 1 migration stop law the migration and the bulk port hold together,
  4 instance cancellation laws beside them over `WORLD_CANCEL_INSTANCES`,
  8 tenant laws and 2 job laws), its fixed world (`WORLD_*`, the three neutral diagrams
  `NEUTRAL_DIAGRAMS` with fixed element ids), its tenant world (`WORLD_TENANT`,
  `WORLD_TENANT_DEPLOYMENTS`, `WORLD_TENANT_INSTANCES`, `WORLD_TENANT_WAITING`), its job world (`WORLD_JOB`,
  `WORLD_JOB_INSTANCES`) and
  `FakeEngine`, an in-memory engine that passes every law (`FakeWorld.seedWithTenants` adds the
  tenant world, `FakeWorld.seedWithJobs` the job world), with `PatchedRuntime` and
  `PatchedCommands` to change one answer of it in a test.

A board reads lists by these laws: instances and incidents come newest first, in the same order
on every read, incidents also across pages of one, and every page but the last holds its limit,
also where a dialect drops rows of the engine's answer (an instance with an incident from a list
of those without one, the copy of an incident in a calling instance).

A time window narrows the instances by when they started (`startedAfter`, `startedBefore` of
`InstanceFilter`) or ended (`endedAfter`, `endedBefore`) and the open incidents by when they were
raised (`createdAfter`, `createdBefore` of `IncidentFilter`). It holds an instant from its after
bound, inclusive, up to its before bound, exclusive, so windows that meet split time with no
instant in two and none left out, and one whose before bound is not after its after bound holds
nothing. A bound is an `IsoTimestamp`: an instant in UTC to the millisecond, which `IsoTimestamp`
writes from any offset, the precision both dialects record their times in. A running instance has
no end, so an end bound never holds it, whatever the lifecycle asks. A window narrows its filter's
other fields as they narrow each other, all of them holding, and a count follows its search.
Camunda 7's engine holds the history's instance bounds inclusive and its incident bounds
exclusive, so that dialect sends the history's before bound and the incidents' after bound a
millisecond early, and its count in a window over a scope past the 5,000 instances with an
incident it lists is a lower bound (below); Camunda 8 reads a window as `$gte` and `$lt`, its
count past 10,000 a lower bound as ever. Five laws hold both to it by instants read from the world
itself, so no clock but the engine's enters: a window around a scope's starts, ends or raises
holds them all, one wholly before or after them none, with a scope for each other field of the
filter, so a window that drops one fails; a window holds what came at its after bound and never
what came at its before bound; and an end window never holds a running instance.

A tenant narrows the instances and the open incidents to those of one tenant's processes (`tenantId`
of `InstanceFilter` and `IncidentFilter`). A process is a key in one tenant, so `bpmnProcessId` with
`tenantId` is one process across its versions, where the key alone spans every tenant. `null` asks
for the processes of no tenant, which read models name `null` on both dialects: Camunda 7's deployed
without a tenant id, Camunda 8's in its default tenant (`<default>`); no `tenantId` asks for every
tenant. An instance's or an incident's tenant is its version's. Camunda 7 asks the runtime and the
history for one tenant's runs (`tenantIdIn`) or for those of none (`withoutTenantId`), which is the
version's tenant but where a tenant id provider gives a run of a shared definition one of its own
(c7-core's `filters.ts`); `GET /incident` takes no `withoutTenantId`, so the dialect keeps the
incidents whose version names the tenant asked for, filling the page from further windows as it does
past a copy. Camunda 8 filters by `tenantId`, the default tenant's id for none, and reads a tenant's
running count past 10,000 from that tenant's process statistics, never another tenant's. Two laws
hold both to it over the tenant world's instances: a filter with a tenant holds that tenant's
instances alone, a process's across its versions, with or without an incident, by a business key
and in a window around every tenant's runs too, counted alike, and no tenant none of a tenant's,
with a key or without; its open incidents likewise, by a version, an instance or a window too.
Every run of the label fails, so a tenant's runs without an incident are none, where every
tenant's are the read world's. Their saboteurs ignore the tenant, span a key's tenants, read no
tenant as every tenant, drop the tenant without an incident or in a window, or count past the
tenant their search applies.

The open incidents narrow by the element they were raised at (`elementId` of `IncidentFilter`, the
diagram's id: Camunda 7 asks for it and for its multi-instance body, which it names by an id of its
own, and pages both as one list) and by their type (`type`, the engine's own word, as `Incident.type`
names it: `failedJob` on Camunda 7, `JOB_NO_RETRIES` on Camunda 8), each as an element and a type
narrow each other and every other field, a type no incident has holding none. A call activity holds
no incident for one in an instance it called, so a search at it lists that instance's own failures
alone. `countIncidents` counts what the search lists, `{ count, atLeast: true }` where the engine
stopped (`IncidentCount`; Camunda 8's may count more, below), and `getIncident` answers an open
root incident by its id as the search lists it, `undefined` for an unknown id, a copy at a call
activity or one already resolved.
Camunda 7 counts by a walk of its search, since `GET /incident/count` counts the copies too, up to
5,000 incidents, past which its count is a lower bound; Camunda 8 counts by the search's total, a
lower bound past 10,000, and asks nothing for a type that is no word of its kind (upper case,
digits and underscores), which no incident there has, while a word of that kind a cluster does
not know it refuses. Four laws hold both to it over the world: by element exactly the incidents
raised there and none at the call activity, by type exactly those of the type asked for and none
of a type no engine names or of `IO_MAPPING_ERROR`, a word both dialects take that no incident of
the world has, so a request that drops the type fails on a cluster too, a count equal to a walk of
the search in every scope, an exact one, and an incident by its id equal to the one the search
lists, an unknown one undefined. Their saboteurs ignore the element or the type in the search or
the count, drop a type of Camunda 8's kind of word alone (in the search, its window or the count),
list a copy at the call activity, count a copy, call a count within the world a lower bound,
answer an incident for an id the search lists none for, or one that differs from the listed one.
The world holds no copy a law can name by its id and no resolved incident: c7-core's tests pin
that a copy by its id is undefined and c8-core's that a resolved one is, over the answers a
cluster gave for one.

The jobs are an engine's open jobs (`searchJobs`, `countJobs`), those without retries apart
(`withoutRetries` of `JobFilter`): a job without retries has run out of them, stopped and holds an
open incident. `JobFilter` narrows them to a process with its tenant, a version, an instance and an
element, each field as it narrows the incidents, and a search lists them without retries first
(fewest retries left, then by the engine's id, a total order that is not by time). A `JobSummary`
names its id (`JobId`), its retries left (never below 0), where it runs (its instance, its version
and its element, each where the engine names one), the message of its last failure and when it was
created. `countJobs` counts what the search lists, `{ count, atLeast: true }` where the engine
stopped (`JobCount`). Three read laws hold both dialects to them over the world, whose two failing
jobs ran out of retries: the jobs without retries are ORD-1002's at chargePayment and that of the
label instance DSP-3001 called at renderLabel in every scope (the engine, a process with and
without its tenant, a version, an element and an instance, with and without `withoutRetries`),
none at the call activity; each names its instance, its version, its element and no retries left;
and a count equals a walk of the search in every scope, exactly, every page of one but the last
full, the pages in the order of one page and jobs of equal retries by id, the lowest first (by code
unit, as Camunda 7 orders its ids and a cluster its keys of one length; of two keys of different
lengths, which a cluster orders by number, either may come first). A tenant law holds a filter with
a tenant to that tenant's jobs over the tenant world, whose label runs fail in each tenant, and two
job laws hold `withoutRetries` over the job world, where the read world could not tell it from no
filter: a job failed with retries left is a job of its instance, version and element, never one
without retries, neither listed nor counted among them in a scope or engine-wide, and comes after
them in the engine's list; a completed job and the job of a canceled instance that had run out of
retries are listed and counted nowhere, the engine's count of every job that of its walk, though a
cluster keeps the latter's row at 0 retries. Their saboteurs ignore `withoutRetries`, the element,
the instance or the tenant in the search or the count (the engine-wide count among them), read no
tenant as every tenant, list a canceled instance's job, count a completed one or the ended
instances' jobs engine-wide, give a called instance's job to the call activity, name no element or
another version, count past the search, call an exact count a lower bound, reverse a page, list jobs
of equal retries by id the highest first, leave a page short of its limit or ignore the cursor.

The open user tasks are an engine's user tasks that have not ended (`searchOpenTasks`,
`countOpenTasks`). `TaskFilter` narrows them to a process with its tenant, a version, an instance
and an element, each field as it narrows the jobs, and a search lists them oldest first, by when
each was created. An `OpenTask` names its id (`TaskId`), when it was created, where it waits (its
instance, its version and its element, with the element's name as the task carries it, each where
the engine names one), its assignee, its due and follow-up dates and its priority.
`countOpenTasks` counts what the search lists, `{ count, atLeast: true }` where the engine stopped
(`TaskCount`), and where the search cannot list a task the count holds, each of its pages says it
holds a part (`part`, below). Camunda 7 reads its task query sorted by creation and then by id and
counts by its task count, an element alone by a walk of its tasks, a lower bound past 5,000;
Camunda 8 searches its user tasks in the six states of a task not yet ended, by creation, and
counts by the search's total, a lower bound past 10,000, with its open job-worker user tasks,
which its search cannot list (below). Five read laws hold both dialects to them over the world: the
open tasks are ORD-1001's on order@1 and ORD-2001's on order@2, both at the review, in every
scope (the engine, a process with and without its tenant, a version, an element, a process or a
version with the element, and an instance), none of ended ORD-1003, of failing ORD-1002 or of
pulse-dispatch; each names its instance, its version and the element of the user task wait
`getInstanceDetail` names for the instance; each names the assignee its user task assigns it,
`WORLD_TASK_ASSIGNEE` (`demo`, which each dialect's copy of the order diagram assigns the review,
the neutral diagram none), as the instance's user task wait does; a count equals a walk of the
search in every scope,
exactly, oldest first, every page of one but the last full and the pages in the order of one page;
and a listing the engine reads whole names no page a part, the world holding no job-worker user
task. A tenant law holds a filter with a tenant to that tenant's open tasks over the tenant world,
whose claim waits at its check in `pulse-north`, and no tenant to those of none. Their saboteurs
count or list a task of the ended instance, ignore the element, the version, the instance or the
tenant in the search or the count, read no tenant as every tenant, count a version's process for
the version, name no element or another version, no assignee or another one on the task or its
wait, list the newest first or a page in reverse,
count past the search, call an exact count a lower bound, leave a page short of its limit, ignore
the cursor, or name every page or a page after the first a part.

A user task's wait (`WaitState` of the kind `userTask`) names its task where the engine reads it:
its id (`taskId`, the id the task search lists; a job-worker user task's, its job's key), when it
was created (`createdAt`) and its priority, each optional, so a runtime that names none still is
one. Camunda 7 names them from the task rows its inspection of the instance reads (`GET /task` of
the tree's instances: `id`, `created`, `priority`), with no request more; Camunda 8 a Camunda user
task's from the user task search of the instance's waits (`userTaskKey`, `creationDate`, `priority`)
and a job-worker user task's from its job: the job's key, by which Tasklist named such a task and
which the task search cannot list (its pages a part, above), and its `creationTime` (none before
8.9), no priority, since a job's priority on 8.10 orders the workers' activations, not the task. The
read law `detail: a user task wait names the open task the instance's task search lists there, its
id and creation, its priority where it names one, or a task the search cannot list where it lists a
part` holds both dialects to it: over every instance of the world, each task
`searchOpenTasks({ instanceId })` lists is one of its own user task waits, by its id, its element
and its creation, a priority that wait names is its task's, and a wait beyond them stands only where
the search lists a part, by an id the search does not list. The world holds no job-worker user task,
so there the waits name exactly the listed tasks; the C8 adapter's engine suite holds the law over
an instance that waits at two of them
(`packages/connectors/c8/c8-adapter/test/support/job-worker-tasks.ts`). Its saboteurs name no task,
no creation, a task of their own making or another instance's at its element by its id and creation,
a creation a second late or another priority, or, beyond a search that lists a part, no task or a
listed one; a task search that lists an ended instance's task, ignores the instance, names no
element or lists fewer tasks without a part fails it too.

A wait at a job names it (`jobId`, the id the job search lists), optional, on the kinds
`workerTask`, `asyncContinuation` and `timer`. Camunda 7 names the job of an asynchronous
continuation and of a timer from the job rows its inspection reads, an external task's wait none,
since it is no job; Camunda 8 the key of a worker's or a listener's job from the instance's job
search, a timer's wait none, since a cluster runs no job for it, neither with a request more. A
`userTask` wait names its task alone, a job-worker user task's `taskId` being its job's key. The
read law `detail: the waits of an instance and of those it called name the jobs each one's job
search lists, each once by its id, at the element a job names` holds both dialects to it over every
instance of the world and those it called: the waits in each name exactly the jobs `searchJobs({
instanceId })` lists there, a user task's by its `taskId`, each job once and at the element it
names, which a Camunda 7 job that never failed does not. The world holds neither of two cases the
law does not fit: a Camunda 7 job that ran on and failed at a later element, which its row names
while its wait names where it waits, and a user task that runs a task listener, which names its task
alone, so no wait names the listener's job. The C8 adapter's engine suite holds the law over the
instance at two job-worker user tasks too. Its saboteurs name no job, none in a called instance, a
job of their own making, another instance's, the same job twice or one more than the search lists,
or name it at another element.

An instance's own variables (`getInstanceVariables`) are those of its scope as the engine stores
them, running or ended, each a `Variable` of the instance scope, never one local to an element; with
a name that one alone and whole, none for a name the scope lacks, and `undefined` for an instance
the engine does not know. A value listed may be cut where the engine keeps a preview of it
(`truncated`, below), never one read by its name. Camunda 7 reads a running instance's scope from
the runtime and an ended one's rows of its process scope from the history, raw, each beside the
instance, so the id of an execution that is no instance reads as unknown; Camunda 8 searches the
variables of the instance's scope, by the name too and then uncut (`truncateValues=false`), and
tells an unknown instance by reading it. Four laws, named `variables: an instance's own …`, hold
both to it over the world: the running
instances' own variables are the world's, each once, whole and of the instance scope, ORD-1001's
without the variable local to its review; ended ORD-1003 keeps its own, by its name too; each of
ORD-1002's by its name comes alone as its list holds it, while an unknown name, the local variable's
and another instance's find none; and an unknown instance has none to read, by a name too. Their
saboteurs read every scope as the detail does, ignore the name, look a name up in every instance,
cut a named value, say a whole value cut, answer numbers as text, name an element as the scope, list
a variable twice, answer an ended instance with none or as unknown, an unknown instance with an
empty list, or an unknown name as an unknown instance. The world's values fit every preview, so the
engine suites hold the cut: the C8 adapter's lists a string and an object past the cluster's preview
cut and reads each whole by its name, the C7 adapter's reads a value as long whole both ways and,
at history level ACTIVITY, runs the three laws of running and unknown instances, reads an
execution's id as unknown and ended ORD-1003's variables as `unsupported`.

## Where dialects differ

Two dialects answer the same question with the same meaning, or the contract says where they part,
never with a flag that can disagree with what the engine does:

- **A count may be a lower bound.** `countInstances` returns an `InstanceCount`: `{ count }` is
  exact, `{ count, atLeast: true }` is a lower bound: the engine stopped counting there (Camunda 8's
  search stops at 10,000), or Camunda 7 counted past the listing's stop (with an incident at an
  element, by a variable or in a time window, what its listing holds; without an incident, the
  history's count less the runtime's count of the whole scope, below, so in a window it may say no
  more than `≥ 0`). The laws require an exact count over the world and no
  count below 0 in any scope, also where an engine's history misses instances its runtime runs, and
  a surface shows a lower bound as one (`≥ 10,000`, `10k+`). So may the open root incidents of a
  process or a version (`incidents`, with `incidentsAtLeast: true` where the engine stopped
  counting).
- **Camunda 8's incident count may exceed its search.** `countIncidents` is the cluster's total,
  which counts an open incident of a version the cluster no longer answers, while the search leaves
  such an incident out, since the contract's incident names its version. Whether a cluster keeps
  one open is not known yet (unknown A1 of #767), and the world holds none, so the count law holds
  there; a surface shows the count only beside rows that are cut (a cause past its scan, an
  activity's first page with more) and counts whole rows itself (slice C7 of #767), so such an
  incident never makes a whole list's count disagree with its rows; a cause's total or an
  activity's first page counted no greater than the cut rows lags behind them and shows as their
  lower bound, the rows and one more (the cause's last hour, which a cut scan bounds by its rows
  alone, still shows as read: an open point of C7).
- **A listing may hold a part.** A `Page` with `part: true` says the engine listed a part of what
  matches, in the listing's own order (the newest first of the instances, the oldest first of the
  open tasks), so a surface says the list may miss some and never offers "all" of it. Camunda 7
  lists at most 5,000 instances with an open incident of a scope (a version, a process, a business
  key) before it reads their history, so every page of a search with incident past that is a part,
  while its count of a scope the runtime knows whole stays exact; Camunda 8 pages its instances on
  to the end and never sets it there. Camunda 8's open tasks are a part wherever a scope holds a
  job-worker user task, which its task search cannot list and its count holds, so there the count
  exceeds a walk of the search; Camunda 7 lists every task it counts. The laws
  `instances: a listing the engine reads whole names no page a part` and
  `tasks: a listing the engine reads whole names no page a part` hold both dialects to no part over
  the world.
- **Incidents are root incidents.** A `DefinitionSummary` counts the open root incidents over
  every version of its process, a `VersionSummary` those of its version (`incidents`): an incident
  counts at the process it was raised in, never as a copy at a calling instance's call activity
  (Camunda 7 holds one there, Camunda 8 none), so a caller waiting for it is an instance with an
  incident (`withIncident`) whose process counts no incident for it, and so do `countIncidents`
  and `getIncident`. Two laws hold it over the
  world, exactly; their saboteurs count the copy, a process by its latest version alone, every
  version at each version, the instances with an incident as incidents, or a lower bound within
  the world. Each failing instance of the world holds one incident, so the laws cannot tell the
  incidents from the instances that hold one of their own: a dialect's own tests pin that it counts
  incidents. The field is required, a breaking change for an implementation outside this
  repository (2026-11-21).
- **Camunda 7 keeps the incidents' order across pages within a bound.** `GET /incident` sorts by
  the time alone, so the dialect reads every run of incidents raised in the same millisecond whole
  and orders it by id, up to 500 incident rows in a run: every row the filter matches at that
  instant counts, the copies in calling instances and the rows the search drops included, not the
  root incidents alone. Of a longer run, which no request holds whole, incidents may repeat and
  about as many be missed, even within one page, wherever the database orders the run anew between
  requests; the incidents raised before or after it keep their order. The laws' world never
  reaches such a run (c7-core's README).
- **A job is each engine's own.** Camunda 7's are its job executor's (asynchronous continuations and
  timers; an external task is none), a cluster's every kind (a task's, an execution or a task
  listener's, an ad-hoc sub-process's, a job-worker user task's), each of which raises its own
  incident when its retries run out. A Camunda 7 job row names the element it failed at alone, so a
  job that never failed names none; on 8.9 with Elasticsearch or OpenSearch a cluster's exporter
  clears the element of a job it writes as failed, as failing with an error or with its retries set
  in the batch that created it, so there such a job names none and an element's search and count
  miss it; the read and job worlds' seeds fail a job only once its created row shows its element, so
  the read and job laws that name it hold there too (the tenant world's seed does not wait, and CI
  runs the tenant laws on H2 alone). Camunda 7 has no filter that leaves out the jobs outside any
  process instance (a batch's, the history cleanup's, a timer start event's), so an engine-wide read
  holds them, naming no instance, while a read that names a process, a version, an element or an
  instance leaves them out; a cluster holds none, since every job runs in an instance. The worlds
  hold none either, so the laws hold on both. A cluster counts past 10,000 jobs on Elasticsearch and
  OpenSearch as a lower bound, and counts a job of a version it no longer answers, which its search
  leaves out, as with the incidents; Camunda 7 counts a process's or a version's jobs as a lower
  bound past 5,000 message jobs.
- **An open task is each engine's own.** Camunda 7's are the tasks of its task query, active and
  suspended; it has no filter that leaves out a task outside any process instance (a standalone
  task, a case task), so an engine-wide read holds them, naming no instance, version or element,
  while a read that names a process, a version, an element or an instance leaves them out. Tasks
  created in the same millisecond come by id there. A cluster's are its Camunda user tasks
  (`zeebe:userTask`) and its job-worker user tasks, which run as jobs of the type
  `io.camunda.zeebe:userTask` and which 8.10 still runs: its count holds both, its search the
  Camunda user tasks alone, so a scope that holds a job-worker task lists a part (above), and an
  instance waits at one as at a user task (`userTask`, with the assignee and due date its job's
  headers name, by its job's key and creation). Its search sorts by creation alone, so tasks
  created in the same instant come in the cluster's order, which the laws allow. On 8.10 a client
  without the `READ_USER_TASK` grant reads fewer tasks or none, never a refusal. A cluster counts
  past 10,000 tasks on Elasticsearch and OpenSearch as a lower bound. The worlds hold no task
  outside an instance, so the laws hold on both.
- **A cluster lists a long value cut.** Camunda 8's secondary storage keeps a preview of any value
  past its own setting (8,191 characters by default, 4,000 on Oracle), an object's and a list's
  too, so `getInstanceVariables` lists such a variable `truncated: true` with the preview as its
  `valueJson`, which may be no JSON, and reads it whole by its name; Camunda 7 cuts none. A cluster
  answers an ended instance's variables until its retention removes them, Camunda 7 while its
  history keeps them: at history level NONE an ended instance is unknown, and at ACTIVITY, whose
  history keeps the instance and no variable, its variables fail as `unsupported`, never as none.
  A cluster's scope past 10,000 variables fails as `unexpectedResponse`, more than Pulse reads at
  once.
- **A question an engine cannot answer** fails as `RuntimeError` `unsupported`, never as
  `rejected` (a refused change) or `misconfigured` (a connection to fix). So does a command on a
  connection that only reads: it fails before the write leaves, never as a missing item.
- **Refused variable conditions are declared.** `refusedVariableConditions?()` names the kinds an
  engine refuses: `ordering` is `greaterThan` and `lessThan` on a value (`valueJson`), `date` every
  condition on a point in time (`at`), after and before included. The variable laws hold the
  declaration to behaviour: a declared kind fails as `unsupported` in the search and the count, and
  every other condition answers correctly.
- **Migration planning is optional, as a pair.** An engine without `proposeMigration?` and
  `checkMigration?` plans no migration, and a surface offers none; an engine with one of them
  only fails the plan laws. An engine that migrates (`InstanceMigrations`) plans too: the
  instance migration laws take their plan from `proposeMigration` and fail without it. They stop
  no operation; the migration stop law (`migration stops:`) holds the Stop of `BulkCancellations`
  to a migration operation, since the editors stop a migration's run through it.
- **An instance's lists each say whether they were cut.** `InstanceDetail.truncated` holds a flag
  per list (`path`, `incidents`, `waitStates`, `variables`), set where the engine stopped reading
  that list: Camunda 7 cuts the tree of called instances at depth 10 or 100 instances (its wait
  states and incidents then, which span the tree) and its typed variables at 500, its path never;
  Camunda 8 cuts the path at 10,000 runs, the incidents at 200, the called instances at 50 (the
  wait states and incidents then) and the variables at 1,000. A surface counts a cut list as a
  lower bound and every other list as exact. The law
  `detail: each list says on its own whether the engine cut it, never one it holds whole` holds
  both dialects to no cut over the world, whose lists fit every cap, and to every variable the
  world gives an instance where its variables say whole: on engines it proves whole means whole.
  A real cut of one list is each dialect's engine suite, an instance one past its variables cap
  (the C7 adapter's `c7-variables-cut.engine.test.ts`, the C8 adapter's conformance suite): its
  variables alone cut, its screen's Variables tab alone a bound. The mapping of every cap to its
  list is held over fakes: c7-core's `instance-detail.test.ts`, c8-core's `list-cuts.test.ts`.
- **A row of element statistics may stay undivided.** Camunda 8 keeps an incident at the element
  that raised it and counts it at every container around it, so its dialect splits a container's row
  with one incident search per container. Where that search stops counting (above 10,000 on
  Elasticsearch), or where the version's diagram is missing or too long to read so no container is
  known, the row keeps the cluster's counts and says so, `undivided: true`. "Statistics are
  disjoint" does not hold for it, and every surface follows one rule for such a row, in every view
  and JSON form (a board's, a screen's, the model's counts per element):
  - Known stays known. `incidents` is exact: the element's own open incidents together with those
    inside it and in the instances it called. A surface shows that sum worded as what it is,
    incidents together, in the quiet badge, never as the element's own root incidents: no red
    count and no outline from it.
  - Unknown is `null` or "—", never 0. How the sum splits into its own and those in called
    instances is unknown: the row's `incidentsInCalledInstances` is 0 and counts nothing, so a
    form or view model built from it carries `null` there, never 0.
  - Running is a lower bound. `active` counts only what runs there with no incident inside, so a
    surface shows it as one (`{ atLeast }`, "≥ n"), never leaves it out while the row holds
    incidents.

  Camunda 7 never sets it. The law
  `statistics: split incidents raised here from those in called instances` holds both dialects to
  no undivided row over the world, which never reaches that many, and c8-core's tests set it on a
  capped fake exactly where the search stops and on every row with an incident of a version
  without a diagram it can read.

## What it leaves to you

No runtime dependency, no DOM and no Node globals: it imports only its own modules and runs in any
JavaScript host. Reaching an engine (HTTP, credentials, the dialect's REST paths), the links into
an engine's web UI and every word a person reads about a failure stay with the dialect's
implementation and the surface that uses it. So do the use cases of the surfaces: grouping,
triage and which recovery to offer, and of a verdict all but its incident half: the findings a
dialect adds (Camunda 7's jobs, workers, locks and batches), which incidents are copies of
another, how many are read before a count stops, and the words a person reads about it.

## Who uses it

- Pulse for VS Code and Pulse for Orca speak it today: the runtime view they share asks these
  ports, their C7 adapter answers them over the Camunda 7 REST API and their C8 adapter the reads
  over Camunda 8's REST API.
- [`@miragon/pulse-c7-core`](https://www.npmjs.com/package/@miragon/pulse-c7-core), the core of
  that dialect, applies its root-cause rule, the cause of an incident and the verdict for the
  Pulse CLI and the MCP server (`causeKeyOf`, `engineVerdict` in its own words), and its
  `C7Runtime` (`./runtime`) answers every read of `ProcessRuntime` for the C7 adapter and the
  engine connector.
- [`@miragon/pulse-c8-core`](https://www.npmjs.com/package/@miragon/pulse-c8-core), the core of
  the Camunda 8 dialect, answers the reads of `ProcessRuntime` in `C8Runtime` and decides the kind
  of each failure, for the C8 adapter and the engine connector, each over its own wire.
- [`@miragon/pulse-engine-connector`](https://www.npmjs.com/package/@miragon/pulse-engine-connector),
  the MCP server's engine module, runs `ProcessRuntime` over its own wire (`runtimeOf`), with its
  failures as `RuntimeError`, and builds the server's boards over it with the board builder.
- [`@miragon/pulse-board`](https://www.npmjs.com/package/@miragon/pulse-board), the board file
  format, reads a board's numbers in its builder (`./builder`) over seven reads of
  `ProcessRuntime`, by the laws a board reads lists by.

## The admission rule

A port, read model or rule stands in `@miragon/pulse-engine-core` when both dialects answer it with
the same meaning, proven by a law of the conformance kit that both run. The read laws run on
Camunda 7 (Operaton and CIB seven over the C7 adapter's and the MCP server's wires) and on
Camunda 8 (a cluster over the C8 adapter's and the MCP server's wires), the tenant laws on both
too (Camunda 7's on both images over the same wires, Camunda 8's on a cluster with multi-tenancy
over the C8 adapter's and the MCP server's wires), and so do the job laws, all of them in CI; of
the laws of the write ports, each port's a set of its own, the retry port's and the variable port's
run on both (a cluster over the C8 adapter's wire since #842 S4 and S9), and so do the cancel laws
(since S8: Camunda 7 over the MCP server's wire through `engine_cancel_process_instance`, a cluster
over the C8 adapter's and the MCP server's), the others' on Camunda 7 alone. What
stands here ahead of that, the table lists, each with why and the laws that admit it once both
dialects run them; a further entry ahead of the rule is the owner's decision in review, as a row
of the table. A rule only one dialect's surfaces apply (durations, the findings of a verdict
beyond its incidents) stays in that dialect's core until the other answers it too. `FailingRuntime`, the
contract's own runtime that refuses every call with one error, answers no engine and stands
outside the rule, as the `./testing` entry does. `scripts/engine-core-admission.test.mjs` holds
every export of the main entry and each member of `ProcessRuntime` to one of these, by the topics
the kit names its laws by (`definitions:`, `incidents:` …), or by the prefix a member's laws alone
share where others share their topic (`variables: an instance's own`): a proof by laws one dialect
runs alone fails, and so does a row whose laws both run.

| Admitted ahead                                                                                                                              | Answered by                                              | Why it stands here                                                                                                                                                                                     | Admitted once both run                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `TokenMoves`, `TokenMove`, `MoveReasons`                                                                                                    | Camunda 7; no Camunda 8 adapter answers it               | The token move of the editors, `MoveReasons` its rule of a move's reason; a cluster's modification takes no reason                                                                                     | `token moves:`                                                                                                              |
| `BulkCancellations`, `CancelOptions`                                                                                                        | Camunda 7; no Camunda 8 adapter answers it               | The bulk cancel of the editors and its Stop; a cluster's batch cancels its active root instances alone                                                                                                 | `bulk cancellations:`                                                                                                       |
| `InstanceMigrations`                                                                                                                        | Camunda 7; no Camunda 8 adapter answers it               | The migration of the editors, offered beside `BulkCancellations` alone, whose Stop ends its run (`migration stops:`, the row below); a cluster proposes no plan                                        | `instance migrations:`                                                                                                      |
| `ProcessCommands`                                                                                                                           | Camunda 7; no Camunda 8 adapter answers it               | The intersection of the five write ports, which an implementation that answers each of them implements, and the Stop of a migration the editors need of two of them                                    | `incident retries:`, `variable changes:`, `token moves:`, `bulk cancellations:`, `instance migrations:`, `migration stops:` |
| `BulkOperation`, `BulkFailure`, `BulkOperationKind`, `BulkOperationId`, `ProcessRuntime.getBulkOperation`, `ProcessRuntime.getBulkFailures` | Camunda 7; Camunda 8 answers no operation and no failure | The progress of the bulk writes above, which the runtime view reads through the read port                                                                                                              | `bulk cancellations:`                                                                                                       |
| `MigrationPlan`, `MigrationCheck`, `MigrationProblem`, `ElementMapping`, `ProcessRuntime.proposeMigration`, `ProcessRuntime.checkMigration` | Camunda 7; Camunda 8 leaves the optional pair out        | The plan the editors check before a migration; the pair entered as optional before the first release, on the evidence of the Camunda 8 adapter's branch (#543), so that adapter landed without a break | `migration:`, on a runtime that declares the pair                                                                           |

The writes stood in one row, `ProcessCommands`, until 2026-12-08 (S2 of #842, the owner's answer
W8 (a)): a dialect that answers one write could prove nothing. Each write is now a port of its own,
admitted alone once both dialects run its laws, and `ProcessCommands` stays their intersection for
the runtime view, whose adapters say which ports they answer. The split breaks no implementation
outside this repository: `ProcessCommands` has its six members, `CommandHarness` its shape (the
type of its commands a parameter, `ProcessCommands` by default, and the type of its world a
second, `CommandWorld` by default, #842 S4) and `registerCommandLaws` registers
every port's laws as before, while the laws took their port's topic (`incident retries:` for
`commands:`, `bulk cancellations:` for `bulk:`, `instance migrations:` for the migration laws).
The Stop that ended a migration law, which held the bulk Stop to a migration operation in passing,
is a law of its own, `migration stops:`, which `registerCommandLaws` registers too.

Entered by the rule: the open root incidents of a process and a version (`incidents`) on
2026-11-21, their laws passing on the fake, on Operaton and CIB seven and on a local Camunda 8
cluster over the wires above, and a page that holds a part (`part` of `Page`) on 2026-11-28, an
optional field that breaks no implementation, its law passing on the fake, on Operaton and on a
local Camunda 8 cluster; and the tenants (`TenantId`, `ProcessTenants`, `TenantReads`,
`TenantVersions`) on 2026-11-28, their laws passing on the fake, on Operaton and CIB seven and on
a local Camunda 8 cluster with multi-tenancy (8.9.28 and 8.10.9 on H2 with Basic and with
OIDC); and a row of element statistics that stays undivided (`undivided` of `ElementStatistics`)
on 2026-11-30, by the owner's decision of that day, an optional field that breaks no
implementation, its law passing on the fake, on Operaton and on a local Camunda 8 cluster (8.9.28
and 8.10.9 on H2); and the time windows of `InstanceFilter` and `IncidentFilter` on 2026-12-01,
optional fields that break no implementation, their five laws passing on the fake, on Operaton
and CIB seven and on a local Camunda 8 cluster (8.9.28 and 8.10.9 on H2); and the tenant of both
filters on 2026-12-01 (owner decision Q6 of #767), an optional field that breaks no
implementation, its two laws over the tenant world's instances passing on the fake, on Operaton
and CIB seven over the C7 adapter's wire and the MCP server's and on a local Camunda 8 cluster with
multi-tenancy (8.9.28 and 8.10.9 on H2 with Basic) over the C8 adapter's wire and the MCP
server's; and the element and the type of `IncidentFilter`, `countIncidents` with its
`IncidentCount` and `getIncident` on 2026-12-01 (slice C6 of #767), the filter's fields optional,
the two members required, a breaking change for an implementation outside this repository, their
four laws passing on the fake, on Operaton and CIB seven and on a local Camunda 8 cluster (8.9.28
and 8.10.9 on H2) over the wires above; and the jobs (`JobId`, `JobFilter`, `JobSummary`,
`JobCount`, `searchJobs` and `countJobs`) on 2026-12-06 (slice J3 of #841), the two members
required, a breaking change for an implementation outside this repository, their three read laws,
the tenant law and the two job laws passing on the fake, on Operaton and CIB seven and on a local
Camunda 8 cluster (8.9.28 and 8.10.9 on H2, with Basic and with Basic and multi-tenancy, and on
Elasticsearch without security) over the wires above; and an instance's own variables
(`getInstanceVariables`) on 2026-12-07 (slice M2 of #841), required, a breaking change for an
implementation outside this repository, its four laws passing on the fake, on Operaton and CIB
seven over the wires above and on a local Camunda 8 cluster, 8.9.28 and 8.10.9, over the C8
adapter's wire (H2 without security, with Basic and with Basic and multi-tenancy, Elasticsearch
without security) and the MCP server's (H2 with Basic and with Basic and multi-tenancy); and the
open user tasks (`TaskId`, `TaskFilter`, `OpenTask`, `TaskCount`, `searchOpenTasks` and
`countOpenTasks`) on 2026-12-07 (slice U1 of #841), the two members required, a breaking change for
an implementation outside this repository, their three read laws and the tenant law passing on the
fake, on Operaton and CIB seven over the wires above and on a local Camunda 8 cluster, 8.9.28 and
8.10.9, over the C8 adapter's wire (H2 without security, with Basic and with Basic and
multi-tenancy) and the MCP server's (H2 with Basic and with Basic and multi-tenancy); and a user
task wait's task (`taskId`, `createdAt` and `priority` of `WaitState`) on 2026-12-07 (slice U5 of
#841), optional fields, so no breaking change, its read law passing on the fake, on Operaton and
CIB seven over the C7 adapter's wire and on a local Camunda 8 cluster on H2 with Basic, 8.9.28 and
8.10.9 over the C8 adapter's wire, there over an instance at two job-worker user tasks too, and
8.10.9 over the MCP server's; and the incident retry (`IncidentRetries`) on 2026-12-08 (S4 of
#842, the owner's answers W2 (a) and W12 (a) of that day), the first write port both dialects
answer, a port of its own since S2, so no breaking change, its two laws passing on the fake, on
Operaton and CIB seven over the C7 adapter's wire and on a local Camunda 8 cluster over the C8
adapter's, 8.9.28 and 8.10.9 on H2 with Basic and a writer grant (`UPDATE_PROCESS_INSTANCE`),
where a login that only reads is refused as `forbidden`, and on both over the MCP server's
wire through `engine_retry_incident` on 2026-12-09 (S5); and the variable change
(`VariableChanges`, `VariableChange`) on 2026-12-09 (S9 of #842, the owner's answers W1 (b) and
W8 (a)), a port of its own since S2, so no breaking change, its three laws passing on the fake, on
Operaton and CIB seven over the C7 adapter's wire and on a local Camunda 8 cluster, 8.9.28 and
8.10.9 on H2 with Basic and a writer grant, over the C8 adapter's wire and the MCP server's through
`engine_change_variable`, which passed two of them on Operaton and CIB seven too (the server's
Camunda 7 read gave a Long past 2^53 as text until #919): one variable in the instance's own scope,
its value's text as written, and a type refused, since a cluster keeps none; and its fourth law,
the read of the ended instance's Long beyond 2^53 (`variableEndedLossless`), on 2026-12-11 (#919),
over a world value of its own (`{ long }` of `WorldValue`), a breaking change for a seeder outside
this repository, every variable law passing on the fake, on Operaton 2.1.5 and CIB seven 3.0.0 over
the C7 adapter's wire and the MCP server's and on a local Camunda 8 cluster, 8.10.9 on H2, over the
C8 adapter's wire and the MCP server's; and the cancel of a root
instance (`InstanceCancellations`) on 2026-12-09 (S8 of #842, the owner's answers W8 (a), W10 (a)
and W11 (a)), a new port outside `ProcessCommands`, so no breaking change, its four laws passing
on the fake, on Operaton 2.1.5 and CIB seven 3.0.0 over the MCP server's wire through
`engine_cancel_process_instance` (the C7 adapter answers no single cancel) and on a local Camunda 8
cluster, 8.9.28 and 8.10.9 on H2 with Basic and the writer's `CANCEL_PROCESS_INSTANCE`, over the
C8 adapter's wire and the MCP server's; and a wait's job (`jobId` of `WaitState`) on 2026-12-31
(#963, the owner's answer of 2026-12-30), an optional field, so no breaking change, its read law
passing on the fake, on Operaton 2.1.5 and CIB seven 3.0.0 over the C7 adapter's wire and on a local
Camunda 8 cluster, 8.9.28 and 8.10.9 on H2 with Basic, over the C8 adapter's wire, and over the MCP
server's on Operaton and 8.10.9. Three answers Camunda 8 needs entered ahead before the first release
(a count that may be a lower bound, the failure `unsupported` and the declared variable conditions)
and stand by the rule since the read laws passed on Camunda 8 (2026-11-17 and 2026-11-21).
`RootCauses` moved here from c7-core, which applies it as c8-core does; the law "incidents:
details name their root cause in one line and point at a line of their text" holds both to the
bounds of its reading, and its `lineOf` keeps c7-core's (no line without a `Caused by:` line, by
the owner's decision). A breaking change for an implementation outside this repository came with
the tenants: `DefinitionRef`, `CalledProcess` and `CalledInstance` require `tenantId`,
`listVersions` and `getCalledProcesses` take the tenant; another with the lists of an instance:
`InstanceDetail.truncated` is a flag per list (2026-11-28), its law passing on the fake, on
Operaton and CIB seven and on a local Camunda 8 cluster. The live verdict's incident half and the
cause of an incident (`Verdicts`, `IncidentCauses`) moved here from c7-core on 2026-11-30 (owner
decision Q1 of #767), which applies them under its own names and fields, byte for byte as before:
the `verdict:` laws judge the world over each dialect's reads (a warning by the defaults, critical
at its counts and a warning one above them) and an `incidents:` law holds the world's two
incidents, which every harness fails the same way, to one and the same type, so a type that
carries a value that differs from incident to incident, such as its id or key, fails it. They
passed on the fake, on Operaton and CIB seven and on a local Camunda 8 cluster (8.9.28 and 8.10.9
on H2) over the wires above. No law holds the word a dialect names the type by or that the message
reaches the cause: each dialect's own tests pin both. The read world holds one instance per
failure, so a `tenants:` law holds two incidents of one failure to one cause over the tenant world
(2026-12-08, S1 of #671): its three labels, on three versions in two tenants, which every harness
fails at the label's task with one text of its own, share one cause at that element, apart from
the read world's failure at the charge, and group by process and tenant as one in `pulse-north` and
two in `pulse-south`. A message that carries a value of its instance the signature keeps fails it,
and so does a cause key without its element where the charge fails with the label's text, as on
the fake and on Camunda 8. It passed on the fake, on Operaton and CIB seven over the C7 adapter's
wire and the MCP server's, and on a local Camunda 8 cluster (8.10.9 on H2 with Basic and
multi-tenancy) over the C8 adapter's and the MCP server's wires. What the mask hides (ids, quoted
values, numbers) is held by the package's tests and its mutation testing.

It is imported where a dialect is implemented (the `src` of a dialect's core, its main entry alone
and never from the core's `./testing`: c7-core applies `RootCauses`, `IncidentCauses` and
`Verdicts` and its `./runtime` answers
`ProcessRuntime`, c8-core's `C8Runtime` answers it too; the C7 and C8 adapters of the editor
hosts), where the runtime view of Pulse for VS Code and Pulse for Orca reads the answers, which
keeps no contract of its own, and in the board builder of `@miragon/pulse-board`, its main entry
alone. The engine connector, the MCP server's module, runs it in its server layers, its main entry
alone, admitted for the server's boards (the owner's decision of 2026-11-16, the case #488 names:
a second interface needs the same use case with the same rules). The Pulse CLI reaches it through
c7-core on the Camunda 7 REST API and imports its main entry in its layers of a Camunda 8 cluster
alone, where c8-core's `C8Runtime` answers `pulse ping` (#841 L2), its `ClusterStatus` gives
`pulse status` (#841 L4), its `ClusterInspection` `pulse inspect` and its `InstanceWatch`
`pulse wait` (#963). The repository holds that to its import graph (`engine-core-consumers` and
`cli-c8-cores-by-their-main-entries` in its dependency-cruiser config) and the package to its own
modules (`family-core-is-a-leaf`).

## Stability

Below 1.0 without a stability promise: the laws and the fake follow Pulse for VS Code, and a new
question its views need lands as a port, a read model, a law and a saboteur by the admission rule,
ahead of it only as a row of its table. A change that breaks an implementation says so in the
changelog.

## Help and feedback

- **Documentation:** the Pulse servers, CLI and VS Code extension built on this contract are explained at [miragon.github.io/pulse](https://miragon.github.io/pulse/).
- **Bugs and ideas:** found a bug or missing something? [Open an issue](https://github.com/Miragon/pulse/issues).

## Contributing

How to build, test and change Pulse is in [CONTRIBUTING.md](https://github.com/Miragon/pulse/blob/main/CONTRIBUTING.md).
Two rules hold this package on top of the repository's.

### Mutation testing

The five rules, `RootCauses`, `ValueKinds`, `MoveReasons`, `IncidentCauses` and `Verdicts`, are
mutation-tested every night in the repository (StrykerJS over `src/model/root-causes.ts`,
`value-kinds.ts`, `move-reasons.ts`, `incident-causes.ts` and `verdicts.ts` against the package's
own tests at a break of 100; owner decision 2026-11-09, the last two since 2026-11-30). They are
the contract's rules a dialect applies: `RootCauses` in all three interfaces of Pulse (the CLI
reaches it through c7-core, the MCP server through c7-core and c8-core), `ValueKinds` in c7-core
and c8-core (a variable's kind) and the runtime view's core, `MoveReasons` in the editor hosts
alone, the runtime view's core and the C7 adapter, `IncidentCauses` and `Verdicts` in the CLI and
the MCP server through c7-core. A surviving mutant is a wrong rule wherever one runs. Nothing else of the
package is mutated. Locally: `pnpm --fail-if-no-match --filter @miragon/pulse-engine-core exec stryker run`.

### Style

The house rules of Pulse for VS Code, which this package came from: classes, not module
functions (one class per file, public methods first, static utility classes per topic, the
branded id constructors aside), no comments (names and types carry the intent, and no rule is
switched off inline), complexity 10, 300 lines per file (400 for a test file), 60 per function,
no engine word such as a vendor's name or `processDefinitionKey` anywhere in it. The repository's
ESLint config holds the package to them.

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
