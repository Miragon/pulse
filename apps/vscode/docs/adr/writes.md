# Guarded writes

- Status: accepted
- Last reviewed: 2026-12-27 (both hosts keep one run per endpoint and process: Pulse for Orca kept one per profile, so two profiles of one engine could each start one); 2026-12-22 (a write whose outcome is unknown says so: a proxy's 502 or 504 is no refusal of the engine's); 2026-12-12 (a cluster whose profile does not say `"readOnly": false` names that key and the default of its flavor as its read-only note instead of "Pulse reads this engine and changes no data on it": the write policy words it as for a Camunda 7 profile that says `"readOnly": true`, so `pulse.writes` set to `disabled` is named first, and a refusal of its target still comes before both, #942); 2026-12-12 (the line of a write names the `operationReference` it sends where its adapter takes one, a cluster's, as `ref=`: the host kit mints it per write by the server's rule and hands it to that write, #942 point 1, and the line still names no caller); 2026-12-12 (a person signed in to a `camunda8` profile with `oauth` writes beyond this machine where the profile says `"readOnly": false`, as on Camunda 7, owner decision of that day: the write policy counts the sign-in as a person's login on every dialect, and a cluster signed in with client credentials still writes nothing there); 2026-12-11 (a person signed in to an `oauth` profile writes beyond this machine as with a Basic login, since the engine records the person, and the write audit names them; a Camunda 7 engine signed in with client credentials writes nothing there, as a cluster; proposed in the pull request of #929 for the owner's review); 2026-12-09 (the C8 adapter answers the cancel of a root instance too, #842 S8, which the connection leaves out: the panels offer the bulk cancel alone, which a cluster takes not, so the editors cancel nothing on a cluster and the note names the retry and the variable change as before); 2026-12-09 (a Camunda 8 cluster changes a variable too, #842 S9: the C8 adapter answers the variable port beside the retry port where the target's profile writes, under the same write policy, so the note names both writes; a cluster keeps no type, so the change carries none and sets the instance's own scope, its value the JSON text the editor holds, every digit kept); 2026-12-09 (a cluster's Retry shows only on an incident its retry takes, an incident of a job without retries, by c8-core's rule the C8 adapter hands the runtime view beside the retry port, `IncidentRetryRule`, #842 S6, so an `UNHANDLED_ERROR_EVENT` of a job offers none); 2026-12-08 (a Camunda 8 cluster writes one thing, the retry of an incident, #842 S4: the host kit tells an adapter whether the target's profile writes (`EngineConnection.readOnly`), the C8 adapter answers the retry port only where it does, and the write policy holds as on Camunda 7, so beyond this machine a person's Basic login is needed and a cluster signed in with client credentials writes nothing; a cluster whose profile is read-only, the default, still reads "Pulse reads this engine and changes no data on it"); 2026-12-08 (each write a port of its own, #842 S2: a connection carries the ports its adapter answers, audited port by port, and the panels hide the actions of the others; a migration needs the bulk port too, whose Stop halts its run; commands that offer no write count as none, and the writable note names only the writes offered); 2026-11-28 (the confirmation and audit rules live once, in the host kit's `WriteConfirmations`, each host bringing only its dialogs; a single write whose panel closed or was rebound while it asked is dropped like a bulk write, through the one `WriteGuard`, its dialog withdrawn where the host can and its answer audited as `answer=dropped`; the clear-text check reads the same three loopback hosts as `localOnly` and the LOCAL badge, the profile format's `isLoopbackHost`, so the rest of 127.0.0.0/8 is beyond this machine for a login too); 2026-11-18 (a profile's `environment` raises an engine's environment like a workspace value, so an engine on this machine whose profile names `prod-eu` is unclassified and asks for its host); 2026-11-15 (an engine whose adapter brings no commands, a Camunda 8 cluster, reads "Pulse reads this engine and changes no data on it", or its target policy's refusal, before the write policy speaks; `localOnly` and the LOCAL badge keep the literal loopback hosts, while the clear-text check of a login reads the profile format's loopback); 2026-11-12 (a button beside the can't-move sign copies the command; the command for the default engine names its URL with `--auth none`, on which the CLI takes no profile, only the user's `PULSE_CLI_*` environment; the command for a project file's target names its profile with the target's URL, which a `PULSE_CLI_URL` of the user's shell does not replace and which the CLI refuses beside a profile of the same name in the user's config file that holds headers, whatever their names, or credentials for another origin; a target without commands names the target policy's refusal as its read-only note; a token behind an event-based gateway is told to change a variable when a conditional event follows the gateway, and a row the engine's CLI can trigger names its command, with the profile of its project file; a token at the continuation after its event moves); 2026-11-11 (the editor refuses a number beyond the range of a double before it asks, on every engine); 2026-11-10 (the editor refuses a whole number beyond 64 bits before it asks, on every engine); 2026-10-23

## Context

Until v0.1 Pulse only read. The product owner asked for the two writes every cockpit
user reaches for first: retry an incident and change a process variable. Three personas
reviewed the design before it was built (an ops engineer on call, an application
security engineer, the UX designer of the webviews). Their shared concern: a click in an
editor tab must not damage production, a repository must not be able to lower that
protection, and the feedback after a write must be honest.

Issue #18 added a third write: moving a running instance's token from one element to
another, to skip a broken step or run it again after a hotfix. In Camunda 7 and CIB
seven Cockpit that is enterprise-only process instance modification. Three personas
(an engine architect, an ops engineer with a UX designer, a safety engineer) drafted it
in isolation and agreed on the rules below.

Issue #16 added the first bulk write: cancel many instances as one batch, follow it and
stop it. In the C7 family, batch operations and their monitoring are enterprise-only
Cockpit features. Three persona groups designed it in isolation (Sophie, architect for
C7 and C8; Aylin and Eva, ops and security; Clara and Jonas, UX and process developer),
and a ballot of the same three viewpoints signed the merged plan off with amendments.
The maintainer asked for an open concept: bulk retry and asynchronous migration must
later reuse selection, preview, confirmation, progress, Stop and reconciliation without a
redesign. Cancel came first because it is the strictest case.

Issue #17 added the second bulk write: migrate selected instances to another version with
a plan the engine proposes and the user can change. Its own record is
[migrations.md](migrations.md); what it changed in the pieces below is noted here.

## Decision

### Ports

`ProcessRuntime` stays read-only. Writes go through optional ports, one per meaning
(`IncidentRetries`, `VariableChanges`, `TokenMoves`, `BulkCancellations` with the Stop,
`InstanceMigrations`; `ProcessCommands` is their intersection); progress and what a write needs
to be planned are reads (`ProcessRuntime.getBulkOperation`, `getBulkFailures`,
`proposeMigration?`, `checkMigration?`). See
[runtime-contract.md](runtime-contract.md). A connection carries commands only when the
policy allows writes for it, and only of the ports its adapter answers (`EngineAdapter.commands`,
audited port by port), so the core and the webview never decide whether writing is allowed;
they only see which ports are there and hide the actions of the others (`WritePorts`): a
migration needs the bulk port too, whose Stop halts its run.

### Who may write

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Where                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pulse.writes`: `localOnly` (default), `enabled`, `disabled`, scope `application`; only the user's value is read (`inspect().globalValue`), never a workspace or dev container one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `connections/pulse-settings.ts`, `connections/write-policy.ts`, manifest                 |
| `localOnly` means the loopback hosts `localhost`, `127.0.0.1`, `[::1]` of the profile format (`isLoopbackHost`, Pulse's one definition, which the target policy's clear-text check and the CLI read too); the rest of 127.0.0.0/8 and `host.docker.internal` are not local, neither for writes, the LOCAL badge nor a login over plain HTTP                                                                                                                                                                                                                                                                                                                                                                                         | `connections/target-hosts.ts`, `write-policy.ts`                                         |
| A remote target writes only when a person logs in to it: `auth: basic` with stored credentials, or an `oauth` profile a person signed in to (#929); client credentials, an app's login, write nothing there, on Camunda 7 as on Camunda 8; otherwise the engine could not record who changed what                                                                                                                                                                                                                                                                                                                                                                                                                                   | `write-policy.ts`                                                                        |
| Commands exist only for adapters that have them (`EngineRoot.canWrite`: the C7 adapter; the C8 adapter where the connection says the target's profile writes, its retry and its variable change; commands that offer no write, `WritePorts.offered`, count as none) and only after the target policy accepted the connection; without them the read-only note is the target policy's refusal, if any, else, where the adapter writes once the profile does (a cluster's without `"readOnly": false`), the write policy's note, which names `disabled` before the profile's key as on Camunda 7, else "Pulse reads this engine and changes no data on it"; an adapter without commands gets that note before the write policy speaks | `composition-root.ts`, `connections/engine-root.ts`, `connections/connection-builder.ts` |
| A bulk cancel and a migration follow the same policy; there is no setting of their own. The policy's note names the writes the engine's ports offer, all of them on Camunda 7: "Pulse may retry incidents, change variables, move tokens, cancel and migrate instances on …"                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `write-policy.ts`                                                                        |

### How a write is confirmed

The level is worked out when the write runs, not when the panel opened:

| Engine                                                     | Confirmation                                                                                                                            |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| on this machine (loopback), not marked otherwise           | none: the Retry or Save click is the confirmation                                                                                       |
| on this machine, marked test                               | a modal that names instance (business key and id), element, cause, retries or old → new, engine with its environment, host and identity |
| on this machine marked production, and every remote engine | the same modal, then typing the host                                                                                                    |
| any engine, for a move                                     | at least the modal, also on this machine; the remote and production rules above still apply                                             |

`connections/confirmation-policy.ts` works the level out, with a floor per action
(`ACTION_FLOORS`, a `Record` over every `WriteAction`, so a new write has to declare one); the host kit's
`connections/write-confirmations.ts` (`WriteConfirmations`) decides what the dialog asks and which answer
confirms, and records the answer; VS Code's `panels/write-dialog.ts` and Orca's `worker/write-dialogs.ts`
only show the dialogs. A write whose panel closed or was rebound while it asked is dropped
(`core/panels/write-guard.ts`, the one guard of single and bulk writes): the guard tells the
host's dialogs (`AskingPanel`), which withdraw what the host can take back (Orca's prompt card,
VS Code's input boxes through their `CancellationToken`; VS Code's modal takes none), and the
audit records the answer as `answer=dropped panel=closed` or `panel=rebound`, never as confirmed. Settings can only
raise the level, from any scope: a repository, a dev container's machine settings and
the user's own settings fold into the same values, so none of them may lower it. A
remote test engine therefore asks for its host too; if that proves too much friction,
an application-scoped list of test origins would be the way to lower it. The
environment label follows the same rule for workspace values (a repository can mark an
engine production, never turn production into test), and so does a profile's `environment`, in
a project file or the CLI's user config: `test` and `production` count as their setting would,
any other id but `local` as unclassified (`EnvironmentClassifier.namedByProfile`), so an engine
on this machine whose profile names `prod-eu` asks for its host and shows no LOCAL badge. Dialog
text is stripped of control, format and line-separator characters (`NotificationText.printable`).

### Intents carry no authority

The path of a retry, end to end:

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

The webview sends `retryIncident { incidentId }` and `setVariable { name, valueJson }`
(name ≤ 255 characters, value ≤ 64 KiB). The core resolves both against the snapshot it
shows: the incident must be listed and retryable (it has a job or worker task, of a type the
retry port's rule takes where its adapter names one: a cluster's, an incident of a job without
retries, `IncidentRetryRule`); the
variable must be an editable instance-scope variable of a running instance whose value
is not cut off; the type always comes from the snapshot. Values are checked per kind
before anything is sent. A variable that is currently null asks which type to write
("Write as": text, whole number, number, true or false, JSON), and the dialog names it
("Null → text"), so `4117` never turns into a number by accident. The adapter picks the
engine's type within that kind. A whole number holds 64 bits, on every engine (owner decision
2026-11-10): the core refuses one beyond -9223372036854775808 to 9223372036854775807 (the
contract's `ValueKinds.isWholeNumber`, exact on the digits) for a whole-number variable, with its
name and type, and for one that holds null, with the advice to write it as text, which keeps
every digit; a Double or a Json variable still takes it. A number holds a double, on every
engine (owner decision 2026-11-11): the core refuses one beyond -1.7976931348623157e308 to
1.7976931348623157e308 once rounded to a double (the contract's `ValueKinds.isFiniteNumber`:
`Number()` of its text is finite, as the C7 adapter and c7-core read it, so `1e400` or 400 digits
and `.5` are beyond, while `1.7976931348623158e308`, which rounds to the largest double, goes out)
for a Double variable, with its name and type, and for one that holds null, whatever "Write as"
picked (number, whole number and JSON send the same text), with the advice to write it as text,
which keeps it as written. So the C7 adapter, which writes such a number for a variable without a
type as text, by c7-core's rule, as the CLI does, gets none from the editor hosts, whose dialog
would name a number; a test of the adapter holds its reading to `ValueKinds` on the edges of both
ranges. A Json variable still takes it, as JSON text, and so does a number inside JSON. The core
checks no narrower range of a type (a Short or an Integer refuses a larger number only at the
engine, after the dialog). Every value the core refuses before the dialog, of the wrong kind,
beyond 64 bits or beyond a double, comes back numbered (`inputRefusal`, from 1 per panel): the
editor marks its field `aria-invalid` with a red edge, points it at the reason inline and moves
the focus there, and a second refusal with the same reason is a new state, so the focus moves
back and the reason is announced again. An engine's refusal shows inline too, but leaves the
field unmarked, without `aria-invalid` and without the red edge.

### Moving a token

The webview sends `moveToken { fromElementId, toElementId, reason }` (ids ≤ 255
characters, reason ≤ 500). The core offers a move only on a writable engine for a
running instance that is not cut off, and only for a source and target it lists itself
(`views/move-options.ts`, from the deployed diagram in `bpmn/flow-nodes.ts` and the
snapshot). The intent is resolved against that list; anything else is ignored.

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Why                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| The source is a token of the instance itself (not of a called instance, not a boundary subscription, not a sub-process), the only one at its element, not waiting at an event-based gateway (a token behind the gateway waits for one of its events, and the refusal names the way on, below; at the continuation after its event, `asyncContinuation`, it waits there no longer and moves), not multi-instance, not in an event sub-process or a repeated sub-process | v1 moves only unambiguous tokens; the element-instance model can lift this later |
| Refused targets: start events, boundary events, events behind an event-based gateway (the list Camunda 8 Operate uses), end events, event sub-processes, multi-instance elements, elements in a sub-process that runs more than once, other processes                                                                                                                                                                                                                  | a move never ends the instance; the engine could not pick the scope              |
| Any other element of the process is a target, also one that does not wait                                                                                                                                                                                                                                                                                                                                                                                              | as in Cockpit and Operate; the token runs on until it waits                      |
| Warnings, not refusals: a converging join the token newly reaches or no longer feeds, a target that already holds a token, a sub-process that keeps running with other tokens; the join search stops at the next fork, so a join behind a nested fork and join gets no warning                                                                                                                                                                                         | Operate warns about a stuck join too; a second move can fix it                   |
| A token with an incident can be moved; the review says it cancels the step and closes the incident                                                                                                                                                                                                                                                                                                                                                                     | skipping a step that Retry cannot fix is the main use                            |
| A reason is required: trimmed, 1–500 characters, one line (`MoveReasons` in the contract, checked by core and adapter); it goes to the engine as the annotation of its operation log                                                                                                                                                                                                                                                                                   | the reason lives in the engine, not in our log                                   |
| Variables are not part of a move in v1                                                                                                                                                                                                                                                                                                                                                                                                                                 | cancelling the source drops its locals; edit in the Variables tab first          |

The refusal of a token behind an event-based gateway names the way on. A conditional event after the
gateway goes on when a changed variable meets its condition, so every row there names the Variables
tab. A row the engine's CLI can trigger names its command: the adapter gives it through the runtime
view's port `EngineCli`, and the core words it after the editors' own way on (`CliWayOut`: "Trigger
<event> with the CLI: <command>"), so no CLI command stands in the core. The C7 adapter's `PulseCli`
gives `pulse advance <instance> --activity-id <event>` for a message, a signal or a timer that alone
waits at its activity in the instance tree (the CLI refuses an activity where more than one waits),
and names the engine the editor shows (`CliTarget`, from the connection builder): `--profile <name>
--url <endpoint>` for a target of a project file, whose profile the CLI finds when it runs in that
file's folder or below it, and `--url <endpoint> --auth none` for the default engine of a folder
without one, which the editor reaches without a login. A `--url` without `--profile` selects no
profile in the CLI, so that command takes nothing of a profile the CLI would otherwise select itself
(`PULSE_CLI_PROFILE`, else the default profile of a project file or of the user's config file): no
headers, no login, no process engine name, no read-only flag, and such a profile that is missing or
refused, or a broken default profile, fails nothing. Only the user's `PULSE_CLI_*` environment
applies, the user's own shell settings: `PULSE_CLI_HEADERS`, `PULSE_CLI_ENGINE`,
`PULSE_CLI_READ_ONLY`, `PULSE_CLI_TIMEOUT`, and `PULSE_CLI_AUTH` with its credentials, which `--auth
none` overrides, as the editor sends no credentials to its default engine. A config file the CLI
cannot read at all (no JSON, a project file under its former name) still fails the command, as it
fails every command. With `--profile` the CLI resolves each value on its own, a flag before a
`PULSE_CLI_*` variable before the profile's value, so without the `--url` a shell that exports
`PULSE_CLI_URL` sent the command, with the profile's engine name and headers, to that URL instead of
the engine the editor shows. The `--url <endpoint>` beside `--profile` (owner decision 2026-11-12)
beats the variable, so the command goes to the URL the editor shows; everything else still resolves
per value. The profile's headers, login and process engine name go along, and a `PULSE_CLI_*`
variable, the user's own shell setting, beats each of them: a process engine name, the profile's or
`PULSE_CLI_ENGINE`'s, names `/engine/<name>` under that URL. A profile of the same name in the
user's config file, which the CLI takes as a whole in place of the project file's, sends its headers
and credentials there only when its own URL has that origin (scheme, host, port): beside a `--url`
of another origin the CLI refuses a profile of the user's that holds headers or credentials (every
header it stores, whatever its name, Basic auth, OAuth, a bearer token; CONFIG, owner decisions
2026-11-12), so the copied command fails with the CLI's error instead of sending them to the URL the
project file names. In the common case the user's profile names the project file's engine, and the
command runs with it. The command delivers that event to this token's execution or executes its
timer job, nothing beyond this instance, and the instance runs on to its next wait state as when the
event occurs. The CLI refuses a suspended timer job, which the contract does not tell. The command
shows in the tooltip and the accessible name of the diagram's can't-move sign, and a button beside
the sign, "Copy CLI command", copies it. The view model carries the command apart from the sentence
(`WaitRow.cliCommand`, set only on a row whose refusal names one, never read back from the text),
and the webview sends it through the panels' `copy` intent, so each host copies it with the feedback
it gives every copy (VS Code's status bar, Orca's frame). On a writable engine the element's name in
the Waiting tab focuses that button, the keyboard path to it; the button names the refusal as its
description.

The C7 adapter reads the activity instance tree (read-only), refuses 0, more than one or
a multi-instance body at the source, and sends one modification on stdin: start before
the target, then cancel exactly that token by its activity or transition instance id
(see [c7-adapter.md](c7-adapter.md)). The adapter reads the tree when the write runs: a
token that left since the snapshot is refused ("no token waits"), one that left between
that read and the modification makes the engine refuse the whole request, so the core
does not re-read before the write. A new token that reached the same element meanwhile
is the one that moves. The review list
and the modal name what happens (cancel, closed incident, listeners and input
mappings run, sub-process entered or ended, warnings, the reason),
end with "This can't be undone." and, when the engine has no login, "No login: the
engine records neither who nor why.": the C7 family writes the operation log only for an
authenticated user. After the move the panel reloads once and says where the token
waits now, that it failed there, that the instance ran to its end, that the engine
still shows the same token at the source, or that it could not read the instance again; a
refusal says that nothing was changed.

### Feedback

One write per panel at a time. The view carries the write state (`pending`, `done`,
`cancelled`, `failed` with the reason) so the webview can show "Retrying…", keep the
editor open on failure and close it when done. A write that left without the engine's own answer
(a timeout, a broken connection, a proxy's 502 or 504) says that it may have been applied and to
check the state first, never that nothing was changed, and Pulse does not send it again. After a
retry the panel reloads and keeps
checking for a minute (2, 5, 10, 20, 40, 60 s) until the instance settles: "Failed
again" with the new root cause, "Moved on", or "Waiting … for the next attempt" while the
element still waits as it did when the retry was asked for (a wait of another kind or a later
since there, the user task after an asynchronous continuation or the items of a multi-instance
body, is moving on). The C7 job executor can take up to a minute to pick a retried job up; checking stops when the
user refreshes or writes again. The outcome is a strip of its own under the header. After
a variable change the panel offers "Retry now" when exactly one incident can be retried:
the change happens on the Variables tab, the incident card's Retry sits on another. A warning marks a process variable
that the failing element shadows with a local one.

### Bulk cancel

The definition panel cancels many instances of the version it shows as one asynchronous
bulk operation (a C7 batch), follows its progress and can stop it. The screens are in
[user-interface.md](user-interface.md).

```mermaid
sequenceDiagram
  actor user as User
  participant view as Webview
  participant panel as core: BulkIntents, BulkWrite, BulkFollow
  participant host as extension: bulk dialog, audit
  participant engine as ProcessRuntime and BulkCancellations

  user->>view: tick rows, Cancel instances…
  view->>panel: toggleInstances(ids), startBulk(cancelInstances)
  panel->>panel: keep only loaded rows that may be cancelled
  panel->>engine: searchInstances(instanceIds, definitionId)
  panel->>host: confirmBulk(count, facts)
  host->>user: modal, type the count, type the host, reason
  host->>host: audit line for the answer, then the ids
  panel->>engine: cancelInstances(ids, reason) through the audited commands
  engine-->>panel: BulkOperationId
  loop while a panel of the process is watched
    panel->>engine: getBulkOperation(id) in the engine lane
  end
  panel->>engine: countInstances(submitted ids still running)
  panel->>host: audit line with the outcome
  panel-->>view: strip: cancelled n, or stopped with n still running
```

**The ids come from the core, never from the webview.** `toggleInstances` names ids
(at most 1000, checked by `MessageGuards`), but the core keeps only those among its
loaded rows that an offered action may touch (running or suspended); everything else is
dropped. "Select all n running" names nothing: the core takes n from its scope counts
and collects the ids itself (the panel's filter narrowed to running instances, pages of
250). Pulse sends the engine ids, never a query or filter. Selecting and starting are
ignored when the panel cannot write or shows the _Ended_ scope. The selection is
cleared when the filter or the version changes, and when a run registers, before its
submit; it comes back when the engine refused the start. Ticks and Load more keep it.

**The cap refuses, it never cuts.** A bulk operation takes at most 1000 instances. When
more run, the selection bar says "1234 match · narrow the filter to 1000 or fewer" and
offers no Select all; a toggle that would go beyond 1000 is refused as a whole. Pulse
never cancels the first 1000 of more without saying so. The bar reads the scope counts as
exact: a count that is only a lower bound (`atLeast`) comes from a dialect that does not write
today, and the first one that does carries the bound into "Select all" and the cap note.

**Re-read before the dialog.** `BulkWrite` reads the selected ids again
(`searchInstances` with `instanceIds` and the panel's `definitionId`, one call). Only
those still running or suspended are planned; the rest (ids that are not in this
version too) count as skipped, are named in the dialog as "already ended" and are never
counted as failed. When nothing is left the panel says "Nothing left to cancel." and asks
nothing. An instance that ends between the dialog and the engine's work is skipped by
the engine, not failed.

**Confirmation.** The level is the single write's, worked out the same way; a bulk
cancel always asks for more:

| Engine                                                                 | Confirmation of a bulk cancel                                   | Audited as      |
| ---------------------------------------------------------------------- | --------------------------------------------------------------- | --------------- |
| on this machine (loopback), not marked otherwise                       | the modal, then typing the count; no reason asked               | `typeCount`     |
| on this machine, marked test                                           | the modal, typing the count, then an optional reason            | `typeCount`     |
| on this machine marked production or unclassified, every remote engine | the modal, typing the count, typing the host, a required reason | `typeCountHost` |

- The modal's facts, one short line each: "Cancel 44 instances of Order fulfillment v3?",
  the filter (scope, element, business key), the first three in one line
  ("ORD-1, ORD-2, ORD-3 and 41 more", the short id where there is no business key),
  "3 already ended, left alone" only when some did, what lasts ("Called instances end
  with them." and "Can't be undone; Stop only halts the rest."), "Checked just now" and
  the engine line with host and identity. The title carries the count, so the dialog
  does not repeat it; it stays short with 1000 instances as with one.
- The count is typed as digits, exactly ("Type 44 to cancel 44 instances"), and the prompt
  writes it as those digits twice ("Type 1000 to cancel 1000 instances", where the title
  groups it: "Cancel 1,000 instances of …?"). Its prompt names engine, environment and host
  and repeats the action's warning; an empty box shows no error yet.
- The reason is asked only for actions that send it to the engine (`takesReason`), with
  the action's prompt ("The engine keeps it with the cancelled instances. Pulse does not
  log it."). It is cleaned first (`NotificationText.printable`, then trimmed) and then
  checked: at most 500 characters, and not empty where it is required, so a reason of
  only invisible characters does not pass. An empty optional reason is sent as none. The
  engine keeps it with the cancelled instances (C7's delete reason). Pulse never logs it,
  and the C7 adapter removes it, raw and JSON-escaped, from every engine error.
- `connections/confirmation-policy.ts` (`bulkConfirmationOf`) and the host kit's
  `WriteConfirmations.confirmBulk` implement it, checking the count, the host and the reason
  again after any dialog (VS Code's input boxes hold them as you type, Orca's prompt card does
  not); the webview button is never the confirmation. A panel that was closed or rebound while
  its dialog was open writes nothing (`WriteGuard`).

**One run per engine and process.** `BulkRuns` holds the run of each BPMN process and
refuses a second one while a run is active. Both hosts keep one `BulkRuns` per endpoint (the
host kit's `EngineBulkRuns`, keyed by the URL's origin and path), not per profile or
credentials, so every panel of that process on that engine shows the same run, and a
connection reload or a rebound panel keeps it. While a run is active the selection bar says
"Wait until cancelling 44 instances ends" instead of the action. `BulkWrite` checks again
after the dialog; when another panel started a run meanwhile, it says "Another bulk write
runs on this process." and submits nothing. A run lives in its host's memory only: a window
reload of VS Code or a restart of the Orca plugin loses track of it, the audit's `bulk=`
lines remain, and the batch keeps running in the engine.

**Progress.** The panel polls `getBulkOperation` through the engine lane (cadence and
gating in [live-updates.md](live-updates.md)). One watched panel follows a run; it lets
go when it is hidden or closed, and any watched panel of the process picks the run up
again when it loads or is shown. An operation is worked off when it ended, when
`completed + failed` reached a known total, or when the engine no longer knows it (C7
below history level FULL). Then the core counts the submitted ids that are still running
(one `countInstances`); that count decides the outcome, the panel reloads once and the
outcome goes to the audit. Progress counts are capped at the submitted count. The strip
shows "No progress for" and the idle time when nothing moved for 2 minutes on a local engine and 5
minutes elsewhere, counted only while a panel watches and from the moment one comes back.
A failed read is no stall: the strip warns "Pulse can't read its progress: …" with the
problem, which is "Paused until the engine accepts the login again." while the engine
lane is blocked.

**Stop.** One click, no confirmation: it only halts, it is idempotent and audited, and
it uses the commands of the current connection; without commands there is no Stop. The
strip says "Stopping…" until the operation no longer runs and a second count settled,
then "Stopped. 23 of 117 cancelled, 94 still running." with "Select the 94 still
running" (only while the run's version is shown) and Dismiss. Stopping does not undo
what is done. When the engine still holds the operation suspended (its delete failed
against a running job), the strip says "The engine keeps the halted operation. Stop
again to remove it." and offers Stop once more. A failed Stop returns the run to where
it was with the engine's message; an unauthorized, forbidden or misconfigured answer
also blocks the engine lane.

**Outcomes and failures.** A submit that fails as `unreachable` (a timeout included),
`unexpectedResponse` or `engineFailure` has an unknown outcome: the engine may have
started the batch. Pulse never retries a submit on its own. The strip says "Unknown
whether cancelling started." and offers "Check instances" (one count of the submitted ids
still running, then a reload) and Dismiss; the next bulk write re-reads anyway. A refusal
(`rejected`, `forbidden`, …) is "Could not start cancelling.", and the selection comes
back. A finished run names the instances that had already ended; one with instances
still running names them with "Select the n still running".

### Audit

Every confirmation and every write is a line in the "Pulse" log channel: engine,
origin, environment, confirmation shown and answer, operation, ids, variable name, type,
byte size, result; for a move the instance, `from` and `to`, the reason's length and
`oplog=none` when the engine has no login. Never values, the reason, credentials or
command lines. `WriteAudit`
(`connections/write-audit.ts`) writes the lines; `AuditedCommands` wraps the commands of
every writable connection. The C7 adapter passes values on stdin, not as arguments, and
removes the submitted value and the reason from engine errors.

A write whose adapter sends an `operationReference` (the C8 adapter's, through
`withOperationReference` of `EngineCommands`) names it after the operation, as the MCP
server's line does: `retryIncident ref=6047811963092183 engine=… incident=… result=done`.
`WriteAudit` mints it per write by the server's rule (53 random bits, at least 1,
`connections/operation-references.ts`) and runs the write with commands that send it, so what
the cluster records of a write it received carries the reference the line names, also where the
line says the write failed (a 504 may have applied). A write refused before it was sent, such as
the retry of an incident no longer open, names a reference no record holds. The line names no
caller: the engine records the login a write was sent with, where there is one. A Camunda 7
write names none, since the C7 adapter sends none.

A bulk cancel writes, in this order:

| Line                                                                                                   | When                                             |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `confirm cancelInstances … confirmation=typeCountHost answer=confirmed selected=47 skipped=3 count=44` | after the dialog, also when cancelled or dropped |
| `cancelInstances … part=1/1 ids=…`, 100 ids per line                                                   | before the submit                                |
| `cancelInstances … count=44 reason=given result=done bulk=<operation id>`                              | after the submit (`reason=none` without one)     |
| `stopBulkOperation … bulk=<operation id> result=done`                                                  | after each Stop                                  |
| `cancelInstancesOutcome … bulk=<operation id> phase=finished done=44 remaining=0`                      | when the run ended (`phase=stopped` after Stop)  |

The ids are written before the submit, so they survive a submit whose outcome is
unknown. The operation id ties the lines of one run together; there is no correlation
number of Pulse's own. Never the reason's text, business keys or filter values. The
outcome line comes from the core through `PanelEffects.reportBulkOutcome`
(`WriteAudit.recordOutcome`).

### Open for further bulk writes

Bulk retry and migration reuse everything above. Each adds a port method of its own
(no generic `submitBulk(kind, payload)`), one `BulkAction` with its `BulkWording`, and
one kind literal (`BulkOperationKind` in the contract, `BulkKind` in the protocol).
Migration needed three reads besides its write (the proposal, the check and the reasons of
failed items), because a plan has to be built and checked before it is confirmed; the
reasons are kind-neutral and serve every bulk write.
`BulkAction` (`packages/core/runtime-view/src/core/panels/bulk-action.ts`: `CancelInstancesAction` and
`MigrateInstancesAction`) owns
what differs per kind: which instances are eligible and the filter that finds them, how
many the scope counts offer, whether it sends a reason, and the port call. Its wording
holds every kind-specific text: offer, verbs, what is eligible ("running") and skipped
("already ended"), what lasts, the warning, what was not done, the stall hint and the
reason prompt; they reach the dialog through `BulkRequest.warning` and
`BulkRequest.reasonPrompt`. The list of actions drives the offers and which rows can be
ticked; "Select all" uses the first. Selection, re-read, dialog, runs, progress, Stop,
reconciliation and the strip stay. The selection stays one for all actions (decided with
#17): cancel and migrate find the same instances eligible, running or suspended. The
second action brought these additions, all optional for the first:

- `BulkWrite` asks its subject to `prepare` the preview and the dialog request: the
  definition panel re-reads the selected ids (`SelectionPreview`), the migration tab also
  re-checks the frozen plan and where instances wait (`MigrationPreview`).
- `BulkAction.arrivedFilter` counts the instances that reached their goal, besides
  `eligibleFilter` for those still left; the outcome then names what ended meanwhile.
  `BulkWording.arrival` (" to v3") and `BulkPlan.leftOut` reach the strip.
- When items failed, the core reads their reasons once (`BulkFailures`), also before a
  Stop, and the strip offers "Show why". A worked-off operation the engine keeps (C7 with
  failed jobs) offers "Remove batch", which is the Stop; until it is removed the strip
  offers no Dismiss and no other bulk write of the process starts ("The engine keeps the
  batch of the last bulk write.").
- The migration action is not one of the selection bar's offers (no `startBulk`): its
  "Migrate to version…" button sends `openMigration`, which hands the selection over to the
  migration tab, and the tab builds the action with the frozen plan when the user migrates. `BulkOperationId` is opaque and may stand for
  several engine batches; a C7 bulk retry needs two (failed jobs and failed external
  tasks). In the core, `BulkIntents` routes and selects, `BulkRunControl` stops, checks,
  selects the remainder and dismisses, and `views/BulkDecoration` builds rows, selection
  and strip.

### Decisions on the open questions of #16

| Question                            | Decision                                                                                                                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bulk retry first?                   | No. Cancel forces the hard parts: it is destructive, needs Stop, and instances can end between preview and write. Retry is the next ticket and the second `BulkAction`.                                             |
| Synchronous below a threshold?      | No (unanimous). One code path: every bulk cancel is a batch.                                                                                                                                                        |
| Reason required on production?      | Yes `[2:1]`, Sophie dissents. Required where the host is typed (production, unclassified, every remote engine), optional on test, not asked on loopback.                                                            |
| A tree node or a strip?             | The strip only (unanimous). No batch list, tree node or status bar item.                                                                                                                                            |
| Poll only while a panel is watched? | Yes `[2:1]`, Aylin dissents: she wanted a hidden poll at most every 60 s. A hidden run is read again as soon as a panel of the process is watched.                                                                  |
| Stop: suspend, then delete?         | Yes `[2:1]`, as the issue proposed; Sophie wanted delete alone. The spike sided with suspend first: suspend halts the batch even when the delete then fails against a running job ([c7-adapter.md](c7-adapter.md)). |

Four reviewers checked the built feature (contract and adapter, ops and security, UX and
accessibility, architecture); their accepted findings are part of the text above.
Rejected: a correlation number of Pulse's own (the operation id and the outcome line
do it), stopping batch types Pulse does not create (it only stops ids it started), and a
C7 engine test with the job executor switched off (heavy; the fake's stop law covers a
partly worked-off operation).

## Consequences

- The header chip says "Writable" (pencil) or "Read-only" with the reason in its
  tooltip; the status bar icon follows.
- Out of scope: task-local and new variables, deleting variables; for moves:
  batch or definition-wide moves, multi-instance, picking an ancestor, start after,
  skipping listeners or mappings, asynchronous modification, event sub-processes,
  variables in the move, undo. For bulk writes: bulk retry (next, on the same pieces), adopting a batch after an unknown outcome or a window
  reload, runs that survive a restart, a list or history of batches, a tree node or
  status bar item for them, opening a batch in Cockpit, shift-range selection, skip
  options, suspending and activating instances.
- The conformance kit proves all six commands on Operaton, CIB seven and Camunda 7.24.
- Review record: `.context/writes/decision.md` (not versioned).
