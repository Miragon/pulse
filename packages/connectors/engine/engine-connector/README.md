# @miragon/pulse-engine-connector

[![npm](https://img.shields.io/npm/v/@miragon/pulse-engine-connector)](https://www.npmjs.com/package/@miragon/pulse-engine-connector)
[![CI](https://github.com/Miragon/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Miragon/pulse)](LICENSE)

The engine module of Pulse for your own MCP server: the `engine_*` tools that operate Camunda 7,
CIB seven and Operaton engines, and the cockpit view that shows incidents, instances and diagrams
right in the chat. Below 1.0: pin the exact version and update all `@miragon/pulse-*` packages
together.

## Install

```sh
npm install @miragon/pulse-engine-connector @miragon/pulse-widget-shell zod bpmn-js@18.33.1
npm install react react-dom @miragon/pulse-ui @miragon/pulse-blocks lucide-react@1.94.0
```

`zod`, `bpmn-js` and `@miragon/pulse-widget-shell` are required peers, the second line is for the
view bundle; the module needs no MCP SDK package of its own, widget-shell brings it. The
[pulse-starter](https://github.com/Miragon/pulse-starter) composes this module already:
[Build your own server](https://miragon.github.io/pulse/mcp/build-your-own).

## Minimal use

Hand `engineModule` to widget-shell's boot (`createComposedServer({ modules: [engineModule], … })`),
and its views to the view bundle:

```ts
import { mountViews } from "@miragon/pulse-widget-shell/widgets"
import { engineViews } from "@miragon/pulse-engine-connector/widgets"

mountViews({ views: { ...engineViews } })
```

The module ships `./widgets` as TypeScript source, which your bundler compiles, and as
declarations, which your type checker reads, so your compiler flags check your code alone. Your
stylesheet scans that source: `@source "../node_modules/@miragon/pulse-engine-connector/src";`, and the build of the board's
tiles its cockpit renders: `@source "../node_modules/@miragon/pulse-blocks/dist";`. Point it at an engine with
`ENGINE_BASE_URL` (default `http://localhost:8410/engine-rest`), or at several with a profile file
in `ENGINES_JSON` / `ENGINES_FILE`; every variable is in the
[configuration reference](https://miragon.github.io/pulse/mcp/reference#configuration).

## What it provides

- **Operations tools.** One tool per engine operation (process instances, tasks, incidents, jobs,
  history, …), plain JSON for the model.
- **Answers in one call.** `engine_inspect_process_instance` shows where one instance waits and why
  (running or ended, by id, business key or definition key); `engine_status` triages one engine
  into findings by severity, counts and a live verdict, a Camunda 8 cluster with the same keys,
  what it cannot read `null` and named in `unread`. Both cap long lists and name each cut in
  `truncated`.
- **The cockpit view.** `engine_open_cockpit` opens the operations cockpit on any of its views
  (overview, incidents, failure cluster, process, instances, instance, incident, jobs, history,
  board, and the landing: the engines and the server's boards to pick from), with two engines or
  more on the cross-engine overview (each engine's health, job backlog and processes, counts
  only), and returns that view's facts as compact JSON; app-only `*_data` feeds refresh and
  navigate inside it.
- **Boards.** With `ENGINE_BOARDS_DIR`, the module reads the board files of
  [`@miragon/pulse-board`](https://www.npmjs.com/package/@miragon/pulse-board), the format of Pulse
  for VS Code and Pulse for Orca, at boot: `engine_list_engines` names the boards, the cockpit's
  landing lists them, and its `board` view shows one across the engines it names, its numbers built
  by the format's builder in the app-only `engine_board_data` (a failure in its place, never 0;
  each engine has 15 s to answer; kept 30 s per caller, each engine's reads too, so a build that
  missed one engine reads only that one again) and its tiles drawn by
  [`@miragon/pulse-blocks`](https://www.npmjs.com/package/@miragon/pulse-blocks), as in the editors.
- **The web app's screens.** App-only screen feeds read the engine contract in every dialect and
  build a screen of [`@miragon/pulse-screens`](https://www.npmjs.com/package/@miragon/pulse-screens)
  in its JSON form, the numbers the editors show: `engine_screen_processes_data` an engine's
  processes with their latest version, running instances and instances with incident, beside the
  engine's own web app; `engine_screen_process_data` a process in one version (its number, else
  the latest) with every version's counts, the counts on its diagram (root incidents, incidents in
  called instances apart, running), its call targets and the notice that older versions still run,
  beside the version in the engine's web app (a process without a version refused as
  `UNKNOWN_PROCESS`); `engine_screen_instances_data` a page of 50 of the version's instances by
  scope, element, exact business key and variable conditions, its cursor and on the first page the
  counts of its scopes (a condition the engine refuses refused as `REFUSED_CONDITION`);
  `engine_screen_variable_names_data` the names of the version's variables and the kinds of
  condition the engine refuses; the reads that load the engine's database (element statistics,
  the search, history counts, variable names) kept 30 s per caller and arguments, a Camunda 8
  cluster's for every caller, who all read it through the server's one client;
  `engine_screen_instance_data` an instance, running or ended, with its root
  incidents and those of the instances it called, its waits, path, variables and markers, beside
  it the instance in the engine's web app and on Camunda 7 each incident's cause (an instance the
  engine does not know refused as `UNKNOWN_INSTANCE`); `engine_screen_incident_text_data` a root
  incident's stack trace or error message with the line its root cause stands on, cut at 64 KiB;
  `engine_screen_find_data` what the search across engines finds on one engine: the instance with
  the text as its id and up to 20 with it as their exact business key, running and ended, and where
  the engine's history misses running instances (on the floor of 30 s per caller and text);
  `engine_screen_incidents_data`, which no page reads yet and the model's `engine_get_screen`
  does, a page of 50 of an engine's or a version's open root incidents, newest first, narrowed by
  `processInstanceId`, `activityId`, `incidentType` and a window of when they were raised
  (`incidentTimestampAfter`, `incidentTimestampBefore`, each strictly), and on the engine's
  unfiltered first page the processes that hold them with their counts and sum (the processes on
  the engine screen's floor, the first page on its own, both dropped by a write), an instance's id
  or a type its dialect cannot hold refused before any read, 8.10's type on an 8.9 cluster once its
  version is read, before the search;
  `engine_screen_jobs_data`, which no page reads yet and the model's `engine_get_screen` does, a
  page of 50 of an engine's or a version's open jobs, at an element or of an instance, or with
  `failedOnly` those without retries, those first, and on every page the count of both (its first
  page on a floor of its own, dropped by a write), a version's or an instance's id or a cursor its
  dialect cannot hold refused before any read; a list narrowed to a version, an element or an
  instance holds only jobs in instances, and so does the model's list of a process in its tenant,
  which it takes too, its count on Camunda 7 a lower bound past 5,000 message jobs, where the
  cockpit's jobs view of a key alone
  spans its every tenant and on Camunda 7 holds its jobs outside any instance (a timer start
  event's, a signal start event's asynchronous one) and counts exactly;
  `engine_screen_tasks_data`, which no page reads yet and the model's `engine_get_screen` does, a
  page of 50 of an engine's or a version's open user tasks, at an element or of an instance, the
  oldest first, and on every page their count (its first page on a floor of its own, dropped by a
  write), a version's or an instance's id or a cursor its dialect cannot hold refused before any
  read; the model's list takes a process in its tenant too, and a cluster's pages say they hold a
  part where the scope holds a job-worker user task, which its task search cannot list;
  `engine_screen_causes_data`, which no page reads yet and the model's `engine_get_screen` does, an
  engine's open root incidents by process and cause, grouped from its newest (2,000 in pages of 500
  on Camunda 7, 1,000 in pages of 100 on a cluster, c8-core's walk on either), a lower bound where
  that read stopped, under the engine screen's processes, narrowed by a process in its tenant, an
  element (a Camunda 7 multi-instance body's id read as its element), a type, a time they were
  raised before and a message's signature, and where an element, a type and a signature name a
  cause its incidents 50 a page with its count at its element and type (the walk's where it read
  them all, else the engine's, `null` where that failed); the answer is built per call over floors
  dropped by a write: Camunda 7's walk 30 s per caller and filter, 2 a caller and 16 callers an
  engine, each incident kept with its message cut at 300 and its root cause line, a later page
  from it only where it holds that page whole, a cluster's scan per filter for every caller, the
  whole cluster's, a process's and a cause's the very scans the verdict, the status and the
  cockpit's cause read, an incident of a version the cluster no longer answers among them; a
  Camunda 7 answer that names no process and no element says it does not read the incidents
  outside any process, and a cluster that lists no process and holds none says its incidents are
  unknown, never 0 (`unread`). Beside them,
  `engine_screen_verdict_data` an engine's live verdict, the contract's over its open root
  incidents by the `ENGINE_HEALTH_*` thresholds, its root incidents from the engine screen's own
  read, on a floor of 30 s per caller (a cluster's for every caller) from the older of that read
  and its incident scan: on
  Camunda 7 the overview's scan, with the root incidents outside any process it judged
  (`outsideAnyProcess`, a lower bound where the scan stops), as the overview's health summary
  carries them, which no process counts; on a Camunda 8 cluster the processes as `engine_status`
  lists them, past 10,000 with the cluster's count of its open incidents (the web app's start page
  and engine screen read that verdict once the engine screen's figures failed there, a failure its
  feed leads with `[PAST_THE_CAP]`, where `engine_get_screen` keeps the contract's code), and its
  newest 1,000 incidents, which `engine_status` shares, as
  exported, none (`null`) where the cluster lists no process to the server. No view of the cockpit
  reads them; the server's web app renders them.
- **Engines as profiles.** `ENGINES_FILE` or `ENGINES_JSON` hold a profile file of
  `@miragon/pulse-profile`, the format of the CLI and Pulse for VS Code; without one,
  `ENGINE_BASE_URL` and its siblings yield the profile of a single engine. A profile's name is the
  engine id, a secret only the name of an `ENGINE_SECRET_*` variable, and `readOnly` blocks every
  write to that engine: a write registers only beside an engine that takes it, and its `engine`
  enum offers the read-only engines of its dialects too, so a call naming one fails with
  `ENGINE_READ_ONLY`, saying why. A profile the server cannot use is refused on its own: the boot
  warns, `engine_list_engines` lists it under `refused`, a call to it fails with
  `ENGINE_PROFILE_REFUSED`.
- **Several engines, several vendors.** Every tool takes an optional `engine`, else routes to
  `ENGINE_DEFAULT`, else to the file's `defaultProfile` (each must name a profile, else the boot
  fails), else the only profile, else `ENGINE_NOT_SELECTED` lists the engines the tool serves; a
  refused target is never rerouted. Each engine carries a `flavor` (`cibseven` | `operaton` | `camunda7`, default
  `camunda7`; `ENGINE_FLAVOR` for the `ENGINE_BASE_URL` shorthand) that picks its cockpit links and
  branding. A `camunda8` profile (a profile of the file, never the shorthand) signs in with none,
  Basic or `clientCredentials`, its client secret in the `ENGINE_SECRET_*` variable
  `auth.clientSecretEnv` names, never over plain http beyond loopback. Boards read it (the board
  feed, the diagram XML feed), the web app's screen feeds read it, the model's `engine_get_screen`
  and `engine_get_board` read its screens and boards as JSON, `engine_get_process_definition_xml`
  a version's diagram, `engine_status` its triage, `engine_activity_counts` a process's counts
  per element and `engine_process_stats` its numbers, now and per day or hour, each window the
  contract's count, what the contract does not hold `null` and named in `unread` (both on a floor
  per engine, every caller's), `engine_inspect_process_instance` where an instance waits and why
  and `engine_get_process_instance_variables` its own variables, an ended one's too, each read
  anew in Camunda 7's keys over the contract (`src/data/cluster-inspect.ts`,
  `src/data/cluster-variables.ts` without `valueInfo`, a Camunda 7 id refused before anything is
  read), `engine_format_incident_issue` an open incident's ticket draft by its key, its error
  text's first line the message and the whole text the stacktrace where it says more
  (`src/data/contract/cluster-incident-issue.ts`, a Camunda 7 id refused before anything is read),
  the chat's cockpit shows its overview, incidents, a cause, process, instance list, an instance
  (where an incident opens) and its history
  (`engine_cockpit_overview_data`, `engine_health_data`, `engine_incidents_data`,
  `engine_cluster_detail_data`, `engine_process_incidents_data`, `engine_activity_incidents_data`,
  `engine_process_instances_data`, `engine_instance_detail_data` and
  `engine_history_timeline_data` read them), `engine_list_engines` lists it with `dialect` `c8`,
  `engine_retry_incident` retries one of its incidents of a job without retries where its profile
  says `"readOnly": false` on a server with OAuth and the toolset writes (the job's retries set to
  1, then the incident resolved, both requests with the call's `operationReference`,
  `src/lib/core-adapter/incident-retry.ts`; a cluster kept read-only it refuses with
  `ENGINE_READ_ONLY`), and so does the cockpit's _Retry_ on an incident the retry takes, which asks
  first (`src/lib/engine/cluster-recovery.ts`, c8-core's `IncidentTypes.retried`; its gate
  `engine_widget_actions_data` names each Camunda 7 write unserved there and the incident types the
  retry takes, which a plan-a-fix hand-off follows), `engine_change_variable` sets one variable in
  an instance's own scope there alike, its value JSON text with every digit
  (`src/lib/core-adapter/variable-change.ts`, on Camunda 7 in the type the variable has, by
  c7-core's `variableChangeBody`), and so does the cockpit's _Edit_ of an instance's own variable,
  which asks nothing, as Camunda 7's, and holds the saved value while the cluster's lists lag
  (`src/widgets/cluster-variables.ts`), under admin `engine_cancel_process_instance` cancels a root
  instance there, its plan first, the reason in the audit line, a called instance refused naming
  its root (`src/lib/core-adapter/instance-cancel.ts`, on Camunda 7 by c7-core's `callingRoot` and
  the delete `engine_delete_process_instance` sends), and so does the cockpit's _Cancel instance_,
  which asks for the reason and holds the cancelled state while the cluster's read lags
  (`src/widgets/instance-detail/use-instance-cancel.ts`), and no other tool, feed or cockpit view
  offers it: each names the dialects
  it serves, registers only where a configured engine serves it and refuses another engine, a
  default without `engine` above all, with `ENGINE_DIALECT_NOT_SERVED` before anything is sent. A
  server of Camunda 8 engines alone lists exactly those: the engine list, the cockpit (its
  overview, incidents, a cause, process, instance list, an instance, an incident at its instance,
  its history, board and landing), the two JSON tools, the XML tool, the triage, the counts per
  element, a process's numbers, an instance's inspection and its variables, an incident's ticket
  draft and its prompt `draft_incident_ticket`, the retry, the variable change and, under admin,
  the cancel, with the cockpit's gate of them, where a cluster takes writes, and the feeds of the
  board, the XML, the screens and those seven views. The instructions, the refusal
  and the boot's warning name what reads it (the instructions also what writes it), the cockpit's
  model context the views that show it,
  from one place (`src/lib/shared/camunda8-scope.ts`), held to what such a server lists by
  `src/camunda8-scope.test.ts`
  ([Camunda 8](https://miragon.github.io/pulse/mcp/camunda8): the profile, the client, the tests).
- **The engine contract.** It depends on `@miragon/pulse-engine-core`, the contract Pulse for VS
  Code and Pulse for Orca read engines through, and builds a runtime of it on each call, over the
  client that call resolves: c7-core's `C7Runtime` over the module's own client, which a board
  reads through. For Camunda 8 it brings c8-core's `C8Runtime`
  ([`@miragon/pulse-c8-core`](https://www.npmjs.com/package/@miragon/pulse-c8-core)) over a wire
  of its own on `@miragon/pulse-http`: read-only unless the profile says `"readOnly": false` on a
  server with OAuth, signed in with none, Basic or the client
  credentials grant (a token request under the engine's deadline, at most 30 s), its failures in
  its own words, which name the profile's keys and never a secret's variable, the token endpoint's
  URL or the cluster's url: a redirect to either host says whose host it is, and a cluster's text
  reaches the model with both URLs masked.
- **Toolsets that fail closed.** `read-only`, `operations` and `admin`: without an `engine:<toolset>`
  suffix the module runs `read-only` on an unauthenticated server and `operations` under OAuth, an
  empty or unknown suffix falls back to `read-only`, and widget action buttons render only for
  tools the toolset registers.

`admin` is never implied. It holds delete, modify, suspension, migrations and batch retries,
`engine_throw_signal`, the external-task worker protocol (`engine_fetch_and_lock`,
`engine_complete_external_task`, `engine_handle_external_task_failure`) and the reads that only
feed them (`engine_create_migration_plan`, `engine_get_batch`, `engine_get_activity_instance_tree`);
`engine_list_external_tasks` stays below it. Without an OAuth provider the boot refuses
`operations` and `admin` until `MCP_ALLOW_UNAUTHENTICATED_WRITES=true` allows them.
`engine_create_deployment` registers only with
`ENGINE_ALLOW_DEPLOYMENTS=true` on top of `engine:admin`, since deploying BPMN or DMN is code
execution inside the engine JVM. The [toolsets reference](https://miragon.github.io/pulse/mcp/reference#toolsets)
lists every tool.

## Help and feedback

- **Documentation:** every tool, setting and deployment option is explained at [miragon.github.io/pulse](https://miragon.github.io/pulse/).
- **Bugs and ideas:** found a bug or missing something? [Open an issue](https://github.com/Miragon/pulse/issues).

## Contributing

Where the parts live and how to add a tool or a cockpit route is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
