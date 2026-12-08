# Migrating instances to another version

- Status: accepted
- Last reviewed: 2026-12-08 (each write a port of its own, #842 S2: `migrateInstances` is
  `InstanceMigrations`, and a migration is offered only beside `BulkCancellations`, whose Stop
  ends its run, as the migration stop law holds); 2026-11-24

## Context

After a new version is deployed, the running instances stay on the old one. Moving them
needs a migration plan, and in Camunda 7 and CIB seven the Cockpit for that is
enterprise-only. Teams write the REST calls by hand and find unmapped elements only when
the execution fails (issue #17). Operaton, CIB seven and Camunda 7 all have the
migration API in their community editions; only the UI is missing.

Three persona groups reviewed the plan in isolation and signed the merged plan off with
amendments: Sophie (architect for C7 and C8), Aylin and Eva (ops on call and application
security), and Clara, Jonas and Markus (UX, process developer and BPM consultant). Spikes
on Operaton 2.1.5 (below) shaped the contract before any code was written.

## Decision

### The flow

```mermaid
sequenceDiagram
  actor user as User
  participant definition as Definition panel
  participant tab as Migration tab (core MigrationPanel)
  participant host as extension: bulk dialog, audit
  participant engine as ProcessRuntime, InstanceMigrations and BulkCancellations

  user->>definition: tick rows, Migrate to version…
  definition->>tab: openMigration (core-owned ids, source version)
  tab->>engine: listVersions, diagrams, statistics, ids still on the source
  tab->>engine: proposeMigration(source, target), checkMigration(plan)
  tab->>engine: searchInstances(ids at each element where tokens wait)
  user->>tab: change the mapping (select per row or a click on the target diagram)
  tab->>engine: checkMigration(plan), 300 ms after the last edit, latest wins
  user->>tab: Migrate 41 instances…
  tab->>engine: checkMigration(frozen plan), statistics, waiting ids, re-read the ids
  tab->>host: confirmBulk (count, versions, what changes and what stays)
  tab->>engine: migrateInstances(plan, ids) through the audited commands
  engine-->>tab: BulkOperationId
  loop while a panel of the process is watched
    tab->>engine: getBulkOperation(id)
  end
  tab->>engine: getBulkFailures(id) when items failed; two counts: still on the source, now on the target
```

1. **Entry.** Only the selection bar of the definition panel offers "Migrate to
   version…", and only when the process has another version and the engine plans
   migrations (`proposeMigration?`). The intent
   `openMigration` names nothing: the core hands its own selection (a fixed id list, at
   most 1000) and the shown version to `PanelEffects.openMigration` and clears the
   selection. There is no entry without a fixed id list (Eva's veto): "Select all n
   running" covers a whole version.
2. **The migration tab** (`MigrationPanel`, one per engine and process; opening it again
   hands over the new selection) is titled "Order fulfillment v2 → v3 · shop-dev". The
   target picker lists the other versions of the same BPMN process id; the latest is
   preselected only when it is newer than the source, never an older one. On load the
   selection is narrowed to the instances that still run on the source.
3. **The mapping** comes from the engine (`proposeMigration`, `updateEventTriggers:
false`). The table is the primary editor: one native select per source element
   ("Map Review order to", "Not mapped" and the target elements of the same kind), its
   problem linked by `aria-describedby`; rows with a problem come first, then rows
   without a mapping where instances wait. The diagrams help: a click on a source shape
   focuses its row, a click on a target shape maps the focused row; the focused row's
   candidates are outlined dashed on the target. The core resolves every intent against
   both diagrams (`MigrationElements`); one mapping per source element.
4. **Check on every edit.** `checkMigration` runs 300 ms after the last edit, one call at
   a time, and only the newest result counts (`MigrationChecks`). The action row says
   "12 mapped · no problems · checked just now" ("All 12 elements map by id" when the
   ids match) and shows the button or what blocks it; the button is never greyed out.
5. **Elements without a mapping where selected instances wait** are flagged in the table
   ("no mapping", "3 selected wait here") and on the source diagram (danger dashed
   outline). Where tokens wait comes from the source's element statistics (tasks, wait
   events, receive tasks, call activities, async-before transitions; not embedded
   sub-process scopes). Which of the selected wait there costs one `searchInstances` per
   element: for every element with tokens when there are at most 10, otherwise only for
   those without a mapping, and none when even those are more than 10. The button gives
   way to "3 of 44 wait at Review order, which has no mapping in v3." with "Leave the 3
   out" ("1 of 44 waits …", "Leave the one out"); an element without a mapping that Pulse
   could not count blocks with "… Map them first." and offers no leave-out (a refresh
   counts it). The summary then says "1 without a mapping" instead of "no problems", and
   the reason is announced politely. Leaving out is shown in the dialog, audited and named
   in the outcome.
6. **Restarting timers.** An unmapped boundary timer of an element where instances wait
   gets a warning, not a refusal: "The timer 3 days at Await payment starts again."
7. **Migrate.** The plan is frozen when the button is pressed; edits while the dialog is
   open never reach the engine. Before the dialog the core checks the frozen plan again,
   reads the statistics and the waiting ids again (an instance may have moved on to an
   element without a mapping) and re-reads the ids; any problem refuses with a message
   and asks nothing. When the mapping, the target, the source, the selection or what is
   left out changed meanwhile, it refuses with "The plan changed while Pulse checked it.",
   so the dialog and the audit always describe the plan that is submitted. The confirmation is the bulk cancel's ([writes.md](writes.md)): the
   modal, the typed count everywhere, the typed host on production, unclassified and
   remote engines, no reason (the C7 body has no field for one). The modal keeps one short
   line per fact: the first three instances, what was skipped or left out, "Each migrates
   on its own; failed ones stay on v2.", restarting timers, an older or not-latest target,
   incidents, called instances, "New or unmapped timers and subscriptions start now."
   where the source has catching events, "Migrating can't be undone." and, without a
   login, "No login: the engine doesn't record who migrated." The mapping count is on
   the screen. The modal no longer says that listeners and input/output mappings run only
   where the plan starts or ends a scope: it is the engine's rule, the same for every
   migration, and belongs here rather than in each modal.
8. **One code path: every migration is a batch.** `MigrateInstancesAction` is the second
   `BulkAction`; `BulkRuns`, `BulkFollow`, Stop and the strip are those of the bulk
   cancel and show in both tabs ("Migrating instances: 20 of 44 done").
9. **The outcome comes from counts, never from `failed`.** When the operation is worked
   off, the core counts the submitted ids still on the source and those now on the target
   (`BulkAction.arrivedFilter`); the rest ended meanwhile. "Migrated 41 instances to v3.
   3 left out, still on v2." or "Migrated 37 of 41 to v3. 4 still on v2." (danger).
10. **Failures and the leftover batch.** When items failed, the core reads
    `getBulkFailures` once per run: when the run is worked off, or before a Stop of a run
    with failed items if that comes first, because removing the batch removes the engine's
    messages; a failed read neither holds up the outcome nor the Stop. "Show why" opens a read-only document with
    each failed instance, its business key and the engine's reason; a reason that names an
    instance Pulse did not submit is listed without one, and a failure of an instance that
    ended meanwhile reads "ended meanwhile". A C7 batch with failed jobs never ends, so
    the strip says "The engine keeps the batch with 4 failed items." and offers "Remove
    batch", which is `stopBulkOperation`: audited, never automatic. Until it is removed, the
    tab refuses a new migration ("The engine keeps the batch of the last run with 4 failed
    items. Remove it first."), the strip offers no Dismiss and no other bulk write of the
    process starts, so no batch is left behind for good. Back in the tab, the
    selection holds the instances still on the source and the mapping is kept, so the next
    "Migrate 4 instances…" is one fix away. A tab that was hidden while another panel
    followed the run loads again when it is shown.
11. **An unknown submit outcome** (`unreachable`, a timeout, an engine 5xx) reads "Unknown
    whether migrating started." with "Check instances" (the same two counts); Pulse never
    submits again on its own. When the read that filters the ids fails before the submit,
    nothing was sent: the adapter says so and the start counts as refused.

### Contract

Three reads and one write: the write is the port `InstanceMigrations`, which flows through
the write policy and `AuditedCommands` like every write port, and progress already is a read. The
panel offers a migration only where the engine answers `BulkCancellations` too, since a run's
Stop is its `stopBulkOperation`, which the migration stop law (`migration stops:`) holds to a
migration operation.

| Method                              | Port                 | Effect                                                                                                                                     |
| ----------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `proposeMigration?(source, target)` | `ProcessRuntime`     | the engine's mapping between two versions as `MigrationPlan { sourceDefinitionId, targetDefinitionId, mappings: ElementMapping[] }`        |
| `checkMigration?(plan)`             | `ProcessRuntime`     | `MigrationCheck { problems: { mapping?, message }[] }`; it knows nothing about tokens                                                      |
| `getBulkFailures(id)`               | `ProcessRuntime`     | at most 100 `BulkFailure { instanceId?, reason }` of a bulk operation; `instanceId` is optional because an engine may name it only in text |
| `migrateInstances(plan, ids)`       | `InstanceMigrations` | one asynchronous bulk operation of kind `migrateInstances`; ended and unknown ids are skipped; nothing left is `rejected`                  |

The two planning reads are optional, as a pair: an engine that cannot plan has neither and
gets no migration. The laws are in [runtime-contract.md](runtime-contract.md). A plan file is
keyed by BPMN process id and version numbers, not by `DefinitionId`s, which differ per engine
([Plan files](#plan-files)).

### Audit

| Line                                                                                                                                                                       | When                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `confirm migrateInstances … confirmation=typeCount answer=confirmed source=<def> target=<def> mappings=12 leftOut=3 incidents=5 mode=batch selected=47 skipped=3 count=44` | after the dialog           |
| `migrateInstancesPlan … part=1/1 map=Activity_A>Activity_A,Activity_B>Activity_C`, 100 pairs a line                                                                        | before the submit          |
| `migrateInstances … part=1/1 ids=…`, 100 ids a line                                                                                                                        | before the submit          |
| `migrateInstances … source= target= mappings= count= result=done bulk=<operation id>` (`oplog=none` without a login)                                                       | after the submit           |
| `migrateInstancesOutcome … bulk=<operation id> phase=finished migrated=37 stillOnSource=4 ended=0 failed=4`                                                                | when the run is worked off |

Element ids are not values; the pairs make a run reproducible in another environment, and a
plan file of `pulse plan-migration` carries them before a run (Markus' condition). Never the
engine's failure text: it can carry business data from listeners and expressions.

### Plan files

`pulse plan-migration` writes `.pulse/migrations/<bpmnProcessId>-v<s>-to-v<t>.migration.json` in
the format of `@miragon/pulse-migration-plan` (`packages/core/migration-plan`, private, bundled by
the CLI and the editors): `schemaVersion`, `bpmnProcessId`, `source.version`, `target.version` and
sorted 1:1 `mappings` of element ids, an `<id>#…` scope pair among them. _Pulse: Edit Migration
Plan…_ opens the file in a custom text editor of the extension (`MigrationPlanEditors`, view type
`pulse.migrationPlan`, priority `option`, so a plain open stays text) that runs `MigrationPlanPanel`
on an engine that plans, the only one or the one you pick; the command again checks an open editor
on another engine.

| Condition                     | How it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| untrusted input               | `MigrationPlanParser` reads at most 1,048,576 characters, refuses an engine's plan (`enginePlan`), the `FOREIGN_KEYS` names of instance ids, engines, tenants, definition ids and engine options at the root, in a side or in a mapping (`notInAPlan`) and an unknown key of a side or mapping, and notes an unknown root key it never reads; the editor words a parser that throws as a broken file, never as the engine (`PlanReads`)                                                                                                                                                                                                                                                                                   |
| checked like an intent        | each pair must pass the tab's edit check (`MigrationElements.refusalOf`: both elements there, of one kind), a scope pair first its element's own multi-instance loop and the same scope in the target, a body with the same loop kind; which elements a migration maps is the engine's to say, so Pulse keeps no list of kinds: the tab and the editor offer every element with a target of its kind and the body of each multi-instance element (`<id>#multiInstanceBody`, a row of its own) with the bodies of that kind that run their instances the same way, in parallel or one after another (`MigrationElements.mappableSources`, `candidatesFor`); a refused pair is shown, decides the verdict and is never sent |
| checked by the engine         | the rest goes to `checkMigration`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| no ids, no engine             | two version numbers; a number resolves only when exactly one definition has it (`MigrationPlanVersions`), several (tenants) refuse; the engine is the one you open it on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| starts nothing                | a `PlanContext` without commands, bulk runs or confirmations; `plans-start-nothing` keeps `packages/core/runtime-view/src/core/plans` from importing a write or a module that brings one in (the definition and instance panels, the core's entry), and the test 'starts nothing' in `packages/core/runtime-view/test/core/migration-plan-panel.test.ts` sends every intent through recording commands; next steps are Refresh, Open v{s}, Open v{t} and Open file, and a problem of the file offers Refresh and Open file instead of Reconnect                                                                                                                                                                           |
| writes only its file          | a mapping intent passes the tab's edit check (`PlanEdits`: a row it shows, `MigrationElements.maps`) and writes the whole plan through `MigrationPlanText` to its `PlanSource`; VS Code's source is the open document, so an edit is one `WorkspaceEdit` that undo, save and the diff treat as any other, and the editor reads the unsaved text; a root key Pulse ignores is not written back, which a notice says, a `$schema` text is; edits, reloads and changes of the document run one after the other, so an edit always starts from the plan the file holds, a stale plan under a problem takes none, and a write VS Code refuses is named in a notice                                                             |
| checked again                 | changes of the document coalesce until the text rests for 300 ms, so typing reads the engine at most once per settled text; then the editor's own change or one in the text shows its pairs (`PlanReads.revised`, no read of the versions while they stay) and is checked with the tab's debounced `MigrationChecks`, a read; other versions, another process or a problem read everything again, and broken text shows the file's problem until it parses                                                                                                                                                                                                                                                                |
| cannot lower the confirmation | the tab, its entry (the definition panel's selection, Eva's veto) and its confirmation are unchanged; the file seeds nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

The diagrams map as the Camunda 7 Cockpit does: an arrow handle at a source element's corner,
dragged onto a marked element of the target version or clicked and then the element, Esc or a press
beside them cancelling; a second handle removes a mapping; hovering marks the counterpart; the
focused pair, or every pair on request, is an arrow across both diagrams, red where the pair does
not fit; both diagrams pan and zoom together unless you set them apart. The keyboard maps in the
list: Enter on a handle moves to its pick. The migration tab draws the same diagrams.

The editor counts tokens per element (`active + incidents`, the whole version, never summed),
the source version's running and with-incident instances (runtime) and the engine's problems; it
searches no instance, so every history level reads the same. It does not detect another model
behind the same number: it draws this engine's diagrams and checks the pairs against them, and
says it matched by number. A key that changes what a plan names, resolves or checks (a tenant, a
version tag, a model fingerprint) takes `schemaVersion` 2, which a reader of version 1 refuses.

### Facts from the spikes (Operaton 2.1.5)

- `POST /migration/generate` and `/migration/validate` are reads. Generate maps tasks, call activities and boundary and intermediate catch events by id,
  not a plain start or end event or an exclusive gateway; the engine's `SupportedActivityValidator`
  also takes parallel and inclusive gateways, an event sub-process's start and any async element
  (checked in CIB seven 2.2.0, 2026-11-24), so the plan editor keeps no list of kinds. Validate
  reports only failing instructions ("Activities have incompatible types
  (UserTaskActivityBehavior is not compatible with ServiceTaskExpressionActivityBehavior)").
- Validate takes an instruction for any activity (checked in Operaton 2.1.5 and CIB seven 3.0.0,
  2026-11-29): a plain start or end event, an exclusive gateway, a throw event, a service, script
  or manual task without async; it refuses an element inside a multi-instance body whose body has
  no mapping, a body without its inner element, and a boundary event whose event scope, the body
  it is attached to, has no mapping. Generate maps the bodies, the gateways that join or split in
  parallel, an event sub-process and its start and the async tasks too.
- Validate refuses a body mapped to a body that runs its instances the other way, parallel to
  sequential or back ("Activities have incompatible types (ParallelMultiInstanceActivityBehavior
  is not compatible with SequentialMultiInstanceActivityBehavior)"), and a body mapped to an
  element without a loop ("Target activity 'Approve#multiInstanceBody' does not exist"); generate
  leaves such a body out (checked in Operaton 2.1.5 and CIB seven 3.0.0, 2026-11-29). So
  `MigrationElements` maps a body only to a body of its loop kind (`FlowNodes.isSequential`).
- In a migration batch an ended or unknown id becomes a failed job (a deletion batch
  skips it). So the adapter filters the ids first: one query for those unfinished on the
  plan's source.
- A failed batch job has `retries: 0` and no `processInstanceId`; the instance id is only
  in its message ("Cannot migrate process instance '<id>': …"). The batch never ends while
  failed jobs exist; deleting it removes them and their messages.
- An incident and a suspension move with the instance. A mapped timer keeps its due
  date; an unmapped boundary timer becomes a new job that starts again.
- The engine keeps no user operation log entry without an authenticated user.
- The historic `activeActivityIdIn` filter misses a token that waits before an
  async-before task; `activityIdIn` finds it and no element an instance already left.
  The C7 adapter filters by `activityIdIn` since; the element law covers it.

### Decisions on the open questions of #17

| Question                            | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan as a versioned workspace file? | Yes, edited in diagrams (2026-11-24, owner to confirm): [Plan files](#plan-files). Migrating from a file stays out; the tab keeps its entry and its own proposal.                                                                                                                                                                                                                                                                                   |
| Synchronous below a threshold N?    | No: one code path (unanimous after sign-off; 3:3 in the first round). Sophie vetoed a `wait` flag in the contract: Camunda 8 migrates atomically only one instance per request. Aylin, Eva and Jonas withdrew after the spikes: sync names only one failing instance, has no count in its answer and adds a request timeout as an unknown outcome. If users ask for it: an optional `migrateInstancesAtomically?(plan, ids)`, N ≤ 25, never a flag. |
| Instances with incidents?           | Eligible (unanimous): fixing an instance with a new version is the main case. The dialog says "5 have an incident and keep it; retry them on v3."                                                                                                                                                                                                                                                                                                   |
| `updateEventTriggers`?              | Fixed `false` (unanimous): due dates stay, nothing fires again; the dialog says which timers start again.                                                                                                                                                                                                                                                                                                                                           |

## Consequences

- Migration is the first feature that adds three reads at once; `ProcessRuntime` grows
  by `proposeMigration?`, `checkMigration?` and `getBulkFailures`. Every runtime implements
  `getBulkFailures`; the planning pair only a runtime that plans (and every one that
  migrates). Without it the selection bar offers no migration, and `MigrationPlanning` fails a
  proposal or a check as `unsupported`.
- The migration tab does not refresh on its own: the mapping is the user's work. The
  bulk poll goes on, and the tab loads again when the run is worked off or on Refresh,
  keeping the mapping.
- Out of scope: other process keys, variables in the plan, skipping listeners or
  input/output mappings, query-based selection, migrating from a plan file, plan files in
  Pulse for Orca, a model fingerprint in the plan (`schemaVersion` 2), `updateEventTriggers`,
  migrating a sub-process scope by itself, adopting a batch after a window reload.
- Review record: `.context/migration/` (not versioned).
