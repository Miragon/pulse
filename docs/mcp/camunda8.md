# Camunda 8

The server reads Camunda 8 clusters from 8.9 on, through the Orchestration Cluster REST API (`/v2`),
and writes three things: the model and the cockpit retry an incident (`engine_retry_incident`),
change an instance's variable (`engine_change_variable`) and, under `admin`, cancel a root instance
(`engine_cancel_process_instance`) on a cluster whose profile says `"readOnly": false` on a server
with OAuth. A [board](boards.md) shows a
cluster's counts, lists and diagram beside the numbers of your Camunda 7, CIB seven and Operaton engines, in the chat and in the [web
app](../web/index.md); in the chat the cockpit shows its overview, its incidents, a process, a
cause, its running instances, an instance, its history and its jobs, the model reads its screens,
boards, counts per element and a process's numbers as JSON, its diagrams' XML (a
[Claude artifact](claude-artifacts.md) draws them), its status, where an instance waits and why,
an instance's variables and a ticket draft of an incident too, and every other tool and feed reads
the Camunda 7 REST API. The web app reads a cluster whole on its screens (processes, instances,
incidents) with its verdict, its incidents page and its jobs page.

## What a server offers

| Tool or feed                                                                                      | On a Camunda 8 cluster                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `engine_list_engines`                                                                             | Lists it with `dialect` `c8` and its `cockpitUrl`, and names the boards that read it                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `engine_open_cockpit` with `view` `overview`                                                      | The default: the verdict, counts and causes `engine_status` judges, the engine screen's processes counted as it counts them with their jobs without retries, the day's starts and ends; types `null`, every count where it lists no process                                                                                                                                                                                                                                                                                          |
| `engine_open_cockpit` with `view` `incidents`                                                     | The incident list's processes, each counting at least its incidents among the newest 1,000, which break them down by element and type; every count `null` where it lists no process and the scan holds none                                                                                                                                                                                                                                                                                                                          |
| `engine_open_cockpit` with `view` `cluster-detail`                                                | A cause: an element's incidents of one type, the newest 1,000 listed, counted from them or past them by the cluster; by a message signature, which no engine counts by, a count past them `null`                                                                                                                                                                                                                                                                                                                                     |
| `engine_open_cockpit` with `view` `process-detail`                                                | A process: running instances and versions as the process screen counts them, its diagram with the counts per element `engine_activity_counts` gives, open incidents as the incidents count them, incidents by activity as those counts count each element's own, its jobs without retries, opening them in the jobs view, and each element's beside its counts with its open user tasks; no Throughput                                                                                                                               |
| `engine_open_cockpit` with `view` `process-instances`                                             | A process's running instances across its versions in one tenant, named where the key holds several, or the cluster's, as the model lists them, 50 a page by cursor; suspended `null`; the search a whole business key                                                                                                                                                                                                                                                                                                                |
| `engine_open_cockpit` with `view` `instance-detail`                                               | Its root incidents, waits (a user task's by key and priority, since its creation), user tasks completing none, and variables as the web app's instance screen holds them, ended too, a cut list `≥ n`; activity tree and forms `null`, its own incident's remedy the retry where it takes it                                                                                                                                                                                                                                         |
| `engine_open_cockpit` with `view` `incident-detail`                                               | The instance that holds the incident, the incident in focus; one the cluster no longer holds open refused                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `engine_open_cockpit` with `view` `jobs`                                                          | Its open jobs of every kind, those without retries first, 50 a page by cursor, each segment counted, `≥ n` past its count; due date, suspension and priority `null`, no retry                                                                                                                                                                                                                                                                                                                                                        |
| `engine_open_cockpit` with `view` `history`                                                       | The newest 100 steps of its path, all counted, `≥ n` where cut                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `engine_open_cockpit` with `view` `board`                                                         | A board over it and the other engines the board names, with the numbers the editors show                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `engine_open_cockpit` with `view` `landing`                                                       | The engines and boards to pick from; a cluster's row reads its overview's verdict (the web app shows its own start page)                                                                                                                                                                                                                                                                                                                                                                                                             |
| `engine_cockpit_overview_data`, `engine_health_data`, `engine_incidents_data`                     | Their app-only feeds, kept 30 s for every caller                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `engine_process_incidents_data`                                                                   | The process's app-only feed, its reads kept 30 s for every caller                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `engine_process_instances_data`, `engine_jobs_data`                                               | Their app-only feeds, kept 30 s for every caller, a later page read anew                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `engine_instance_detail_data`, `engine_history_timeline_data`                                     | Their app-only feeds, read anew each call                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `engine_cluster_detail_data`, `engine_activity_incidents_data`                                    | The app-only feeds of a cause, its scan and counts kept 30 s for every caller, and of an activity's incidents in a process                                                                                                                                                                                                                                                                                                                                                                                                           |
| `engine_board_data`, `engine_bpmn_xml_data`                                                       | The app-only feeds behind a board: its numbers, kept 30 s per caller, and its diagram                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `engine_screen_processes_data`, `engine_screen_verdict_data`                                      | The app-only feeds of the web app's engine screen and start page: a cluster's processes, its Operate where the profile names `cockpitUrl`, and its verdict                                                                                                                                                                                                                                                                                                                                                                           |
| `engine_screen_process_data`, `engine_screen_instances_data`, `engine_screen_variable_names_data` | The app-only feeds of the web app's process screen: a version, its instances, its variable names; greater, less and a date refused                                                                                                                                                                                                                                                                                                                                                                                                   |
| `engine_screen_instance_data`, `engine_screen_incident_text_data`                                 | The app-only feeds of the web app's instance screen: an instance and an incident's text                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `engine_screen_find_data`                                                                         | The app-only feed of the web app's search: the instance with a key, those with an exact business id (a called instance has its caller's)                                                                                                                                                                                                                                                                                                                                                                                             |
| `engine_screen_incidents_data`                                                                    | The app-only feed of the model's incident list: 50 open incidents a page, by instance key, element, type and time, their processes' counts unfiltered alone                                                                                                                                                                                                                                                                                                                                                                          |
| `engine_screen_jobs_data`                                                                         | The app-only feed of the model's job list: 50 open jobs a page, without retries first, both counts, kept 30 s for every caller                                                                                                                                                                                                                                                                                                                                                                                                       |
| `engine_screen_tasks_data`                                                                        | The app-only feed of the model's task list: 50 open user tasks a page, the oldest first, their count, kept 30 s for every caller                                                                                                                                                                                                                                                                                                                                                                                                     |
| `engine_screen_causes_data`                                                                       | The app-only feed of the model's cause list: open incidents by process and cause from the newest 1,000, one of a version gone among them, a lower bound past them, none counted where it lists no process (`noProcessListed`), kept 30 s for every caller                                                                                                                                                                                                                                                                            |
| `engine_get_screen`, `engine_get_board`, `engine_get_process_definition_xml`, `engine_status`     | The model's reads: engine, process and instance screens, instance, incident, job and task lists, incidents by process and cause (a version by its numeric key or a process in its tenant, called instances marked; incidents by instance key, element, the cluster's type and time, a Camunda 7 id or type refused), a search, a board as JSON with its form's version, diagram XML, its triage                                                                                                                                      |
| `engine_activity_counts`                                                                          | Per element, a process's versions summed as the process screen draws each, its jobs without retries counted where it holds an incident, a lower bound where a job names no element, and its open user tasks where a user task holds a token, `null` where a Camunda user task, or an element its diagram cannot tell, runs and the cluster lists none; a job-worker user task's oldest, a called instance's latest incident and an `undivided` row's split `null`                                                                    |
| `engine_process_stats`                                                                            | Running and with incident as the process screen shows them, open incidents as the engine screen counts them; started and ended per day or hour, each the count of its window, an old one missing what the cluster's retention removed; jobs without retries and open user tasks per tenant, the tasks `null` where a Camunda user task runs and the cluster lists none; per end event, durations and the history's time to live `null`, in `unread`                                                                                  |
| `engine_inspect_process_instance`                                                                 | Where an instance waits and why, by key, business key or BPMN process ID (the match no other match called: a called instance carries its caller's business ID), in Camunda 7's keys: the instance screen's waits, first 10 root incidents, running called instances, first 100 variables and newest 100 steps; the cluster's state and wait words; a user task's key as its task id; element types, job ids and a called instance's root `null` and in `unread`, which also names the instance a step called; a Camunda 7 id refused |
| `engine_get_process_instance_variables`                                                           | An instance's own variables by key, running or ended, in Camunda 7's keys but `valueInfo`: `type` `null`, each value parsed from its JSON, cut past 2,000 characters, one the cluster cut to its preview marked `truncated`; by `variableName` one whole; a Camunda 7 id refused                                                                                                                                                                                                                                                     |
| `engine_format_incident_issue`                                                                    | A ticket draft of an open incident by its key, as Camunda 7's, business key included: Operate's address where the profile names `cockpitUrl`, the error text's first line as the message, the whole text as the stacktrace where it says more (none for a text of one line, in `unread`); a key the cluster lists no open incident by, or a Camunda 7 incident's id, refused                                                                                                                                                         |
| `engine_retry_incident`                                                                           | Where the profile writes: an open incident of a job without retries (`*_NO_RETRIES`) by its key, its job's retries set to 1, then the incident resolved, both with the `operationReference` the audit line names; another incident refused before a write, a Camunda 7 id before anything is sent                                                                                                                                                                                                                                    |
| `engine_change_variable`                                                                          | Where the profile writes: one variable of a running instance by its key, in the instance's own scope, its value JSON text with every digit, with the `operationReference` the audit line names; a type refused, since a cluster keeps none, an unknown or ended instance before a write                                                                                                                                                                                                                                              |
| `engine_cancel_process_instance`                                                                  | Where the profile writes, in `admin`: a running root instance by its key, after its plan, with the `operationReference` the audit line names beside the reason; a called instance refused, naming its root, an unknown or ended one before a write                                                                                                                                                                                                                                                                                   |
| `engine_widget_actions_data`                                                                      | Where the profile writes: the app-only gate of the cockpit's writes, which offers the retry, the variable change and, in `admin`, the cancel on it                                                                                                                                                                                                                                                                                                                                                                                   |

Each tool, feed and view of the cockpit names the dialects it serves, so the server decides at
startup what it offers: a tool registers only where a configured engine serves it (a write only
beside a writable one), and its `engine` parameter offers its dialects' engines (a write's
read-only ones answer `ENGINE_READ_ONLY`). Beside Camunda 7 engines every tool stays, the Camunda 7
tools offer those engines alone and the cockpit every engine; a server of clusters alone lists
those above in every toolset, the
retry and the variable change only in `operations` and `admin` where a cluster takes writes, the
cancel only in `admin`, and its prompt
`draft_incident_ticket`, which drafts through `engine_format_incident_issue`. The instructions,
the refusal below, the startup warning and this table name what reads a cluster, the instructions
and this table what writes one too, held to the marks by
`packages/connectors/engine/engine-connector/src/camunda8-scope.test.ts`.

A call without `engine` goes to the default engine. Where that is a cluster, a Camunda 7 tool
refuses it with `ENGINE_DIALECT_NOT_SERVED` before it sends anything, never on another engine, and
says what reads the cluster instead and which boards name it; the server warns at startup about such
a default. In the cockpit a cluster has an Overview, an Incidents and a Jobs tab, and a row opens
its process. Its running instances open from the overview and the process, a row of them or of its
jobs the instance. A cause or activity row opens its cause, whose rows, like a process's incidents,
open the instance with the incident in focus, as an incident by its id alone does in the chat and
the web app; in the web app an incident card leads to its cause. An instance shows no write but
the retry, its variables' edit and, under `admin`, Cancel on a root instance, its incident rows open nothing, and View process opens its process. In the chat a board's instance or
incident row opens that instance, the incident first. Its process tile opens the process, its chip
the overview, and the cross-engine view names the clusters it leaves out. In the web app the start
page lists its figures and verdict, `/app/engines/<cluster>` its processes and
verdict, its incidents page its incidents, its jobs page its jobs, its instances page the cockpit's
list, a board's tiles its screens.

## Its status

`engine_status` and the web app's verdict feed judge a cluster by the rule and thresholds of
Camunda 7 (`ENGINE_HEALTH_*`): its processes' open incidents, a cluster copying none, and the newest
1,000 of them grouped by cause, a process counting at least those, one of a version the cluster no
longer answers under its process, in the cockpit too. It is the state as exported, since a
cluster's searches lag behind it; a count past 10,000 is a lower bound (`atLeast`). Past 10,000
processes the status lists those it read (`definitionsAtLeast`, named in `truncated`), its total
and verdict the cluster's count of open incidents; named processes it reads alone. Where
the cluster lists no process to the server, there is no verdict and no total (`null`): it may hold
none, or the client may not read them. A process counts its jobs without retries, one count a
process with an instance with incident or an open incident (eight at once, kept 30 s for every
caller, `null` where one failed). Its open user tasks, job-worker ones among them, are one count,
kept alike, of those the cluster lists, without `READ_USER_TASK` no Camunda user task; a named
process's count `null` in `unread` where one may run unlisted, as in `engine_process_stats`
(`pulse status`: as listed). The job executor's backlog (`jobs`), external tasks and batches stay
`null`, named in `unread`; no incident lies outside a process (`outsideAnyProcess` 0). The model's
task list counts job-worker user tasks it cannot list, so there each page says its rows may miss
some (`part`). The CLI's [`pulse status`](../cli/workflow-commands.md) gives the same status by the
same rules and the default thresholds.

## A profile

A cluster is a profile of `ENGINES_FILE` or `ENGINES_JSON`
([Reference](reference.md#multi-engine)); the single-engine variables describe a Camunda 7 engine,
and `ENGINE_FLAVOR=camunda8` stops the server at startup.

```json
{
  "profiles": {
    "orders-c8": {
      "url": "https://camunda.example.com/v2",
      "cockpitUrl": "https://camunda.example.com/operate",
      "flavor": "camunda8",
      "auth": {
        "type": "clientCredentials",
        "tokenEndpoint": "https://login.example.com/realms/camunda/protocol/openid-connect/token",
        "clientId": "pulse-server",
        "clientSecretEnv": "ENGINE_SECRET_ORDERS_C8",
        "audience": "camunda"
      }
    }
  }
}
```

`url` is the cluster's REST root and ends in `/v2`; `cockpitUrl` is Operate's address as you write
it, never derived from `url`. `auth.type` is `none`, `basic` (`username`, `passwordEnv`) or
`clientCredentials` (`tokenEndpoint`, `clientId`, `clientSecretEnv`; `audience` and `scopes` as
your login service needs them). A secret never sits in the file: `passwordEnv` and
`clientSecretEnv` name a variable that starts with `ENGINE_SECRET_`. A fixed bearer token, the
caller's own token (`passthrough`), a URL with credentials or a fragment and a credential sent over
plain `http` beyond this machine (`localhost`, `127.0.0.1` and `[::1]` may take it), to `url` or
the token endpoint, refuse the profile on its own: the server warns at startup, and
`engine_list_engines` lists it under `refused`. So does a person's login (`oauth`), which
[Pulse for VS Code](../vscode/camunda8.md) and the CLI take: the server signs in to a cluster as
itself, with [one client](#one-client-per-server) for every caller. A Camunda 7 profile keeps its
rules.

A cluster's profile is read-only unless it says `"readOnly": false`, and a server without
OAuth keeps every cluster read-only whatever its profile says, which the startup warning names.
With `false` on a server with OAuth, the cluster takes `engine_retry_incident` in `operations`
and `admin`, and the cockpit's _Retry_ on an incident of a job without retries, in an instance and
in a process's incidents by activity, where the chat writes. It asks first, naming the incident, its
instance, the engine and its environment; its toast says that the cluster's lists show the change a
few seconds later, and the row says the retry is scheduled until they do. A cause or an instance
hands the chat a plan of its fix only where the retry takes its incidents; the cockpit's other
writes there are the variable change and the cancel below. Each write leaves the audit line of
[Operations](operations.md), which names its caller, and the cluster's own records carry its
reference.

There `engine_change_variable` sets one variable of a running instance in the instance's own scope,
never in one around it, as JSON text, so a number past 2^53 keeps every digit; a cluster keeps no
type, so a type is refused. The model's reads give the cluster's JSON beside a value whose parse
turned such a number into a string (`valueJson`), nested ones too, and a value goes back in the
form it was read: that text unchanged, so a number stays a number. The cockpit's _Edit_ of an instance's own variable saves without a
dialog, as on Camunda 7, and its toast names the variable and the instance: a text value stays
text, any other takes JSON, a value the cluster cut offers no edit, and the row shows the saved
value until the cluster's lists show the change, or a later one.

Under `admin`, `engine_cancel_process_instance` cancels a running root instance, which ends with
the instances it called and closes its open incidents. As every destructive write it answers its
plan first and cancels on the call that carries the plan's token. It takes a reason, which the
cluster keeps nowhere: the audit line holds it beside the reference the cluster's records carry.
A cluster cancels a called instance not at all, so the tool refuses one and names its root, on
Camunda 7 too, where `engine_delete_process_instance` keeps Camunda 7's cascade. The cockpit's
_Cancel instance_ on a root instance asks first for that reason, naming the instance, the engine
and its environment, and the bar keeps the instance cancelled until the cluster's read shows it
ended.

## One client per server

The server signs in to a cluster as itself, with one token source per engine, built at startup.
Everyone who asks in a chat or signs in to the web app reads what that client may read; no caller's
token reaches a cluster, so a screen's read, the status's incident scan and a process's numbers are
kept 30 seconds for everyone. Give the server a client of its own with read rights only: with
authorizations on, `READ_PROCESS_DEFINITION`, `READ_PROCESS_INSTANCE` and `READ_USER_TASK` on the
resource `PROCESS_DEFINITION` with the id `*`, as the tests grant. Without them the cluster answers
searches with empty lists, not an error. A cluster that takes writes needs
`UPDATE_PROCESS_INSTANCE` there too, for the retry and the variable change, and
`CANCEL_PROCESS_INSTANCE` for the cancel: everyone who may call them writes with that client's
rights, and without the grant each fails `forbidden`, naming it. Where people may see
different processes, run a server for each group. Tokens renew and wait as in the editors
([Tokens](../vscode/camunda8.md#tokens)); a token request waits the profile's `timeout`, else
`ENGINE_REQUEST_TIMEOUT_MS`, 30 seconds at most.

## When a cluster fails

A board shows a cluster that fails in its place, with the reason and what to check. A cluster
below 8.9 names its version, one without secondary storage says it has nothing to
read, and a 404 at the root says that `url` must end in `/v2`; the web app's screens say the first
two with their fix, a refused login (a token endpoint's too) as on Camunda 7. What the model reads
names the profile's keys and the `ENGINE_SECRET_*` family, never a variable's name, the token
endpoint's URL or the cluster's `url`: a cluster's text that quotes either shows it masked, and a
redirect says whose host it points to; each failure names its engine. A diagram over 4 Mi characters
(Zeebe's limit) keeps its badges but rolls nothing up into a collapsed subprocess, which a board
note says (on Camunda 7 too); its elements with an incident, and a container with over 10,000 of its
own, show their incidents together, running a lower bound. Its open incidents take a search per
process with an instance with incident, eight at once; one that fails fails the read of its
processes. An instance's read looks up by key, eight at once, each
scope of its first 1,000 variables it lacks, unless over 20 predate its newest 10,000 steps: those it
finds among its oldest 10,000 element instances, 500 a request. Past 10,000 processes or
10,000 versions of one, its lists fail, showing no part, with
`The cluster holds more than 10,000 …, more than Pulse reads at once.`, which the model reads after
`[unexpectedResponse]` and the web app under Details, beside the verdict on its start page and
engine screen; the processes' failure is kept 30 s.

A write sends nothing again by itself. The cluster's 403 reads `[forbidden]` with the grant it
needs, its 404 and 409 `[rejected]`, a 503 applied nothing; a 504 or a connection lost after the
request left says once that the cluster may have applied the change. A resolution that fails after
the job's update says that the job's retries are 1 and the incident may still read open. A
variable change and a cancel read the instance first, since the cluster answers a key it cannot
place with 503, and one that ended since the search showed it running reads `[rejected]` and
changed nothing; the cancel of a called instance is refused there, naming its root.

## What is tested

The conformance kit of the engine contract proves the server's own Camunda 8 wire on a cluster in
Testcontainers: its 81 read laws and 2 job laws, with multi-tenancy its 8 tenant laws, its 2 retry
laws through `engine_retry_incident` as a writer with a reader's retry refused, its 3 variable
laws through `engine_change_variable` as that writer, its 4 cancel laws through
`engine_cancel_process_instance` under `admin`, the recorded
board's numbers over the kit's world, the web app's screen feeds, the model's instance lists,
search, incident, job and task lists, the incident list narrowed by each filter, an incident's ticket draft, counts per element, a process's
numbers, an instance's inspection as its instance screen holds it, its variables (a value past the
cluster's preview whole by its name), the cockpit's overview, incidents, process, instance list, an
instance with its history, a cause, an incident at its instance and its jobs, and that no tool of
the Camunda 7 REST API reaches the cluster
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/c8-runtime.engine.test.ts`;
`packages/connectors/engine/engine-connector/CONTRIBUTING.md` says how to run a leg). CI runs it
since [#531](https://github.com/Miragon/pulse/issues/531): H2 with Basic for every pull request that
concerns Camunda 8, then its tenant laws with Basic, the other legs nightly. On 2026-11-29 each leg
passed the 57 read laws of that day, one at a time (the time includes starting the containers); the
twelve added since passed on H2 with Basic on both versions on 2026-12-01, the tenant laws with
multi-tenancy too, the job laws on 2026-12-06 alike and on Elasticsearch without security, the
variable laws and the task laws on 2026-12-07 with Basic, with tenants too, the law of a task list
without a part later that day with Basic, an incident's ticket draft that day on H2 with Basic, each
element's open user tasks, a job-worker user task's among them, that day, the incident list's
filters and each type a version names that day alike, a process's and the cluster's open user tasks
too, the retry, variable change and cancel laws on 2026-12-09 on both versions with Basic, and
the nightly legs run them from the
merge on:

| Secondary storage | Security | In CI         | 8.9.28 | 8.10.9 |
| ----------------- | -------- | ------------- | ------ | ------ |
| H2                | none     | no            | 22 s   | 22 s   |
| H2                | Basic    | pull requests | 45 s   | 40 s   |
| Elasticsearch     | none     | nightly       | 51 s   | 58 s   |
| H2                | OIDC     | nightly       | 44 s   | 63 s   |

The editors' C8 adapter passed all twelve legs on 2026-11-29
([What is tested](../vscode/camunda8.md#what-is-tested)). The CLI's suite reads a cluster of the
kit's world with `pulse ping` and `pulse status`, held to the recording, and refuses a command of
the Camunda 7 REST API before it sends (`apps/cli/test/integration/camunda8.it.test.ts`): without
security and with Basic for a pull request, with client credentials, a bearer token and a
person's login nightly; each passed on both versions, the person's on 2026-12-12. A SaaS cluster takes the same profile with its API
client's token endpoint and audience; no test has run on one. Beside the legs CI holds the
server to a recorded board and recorded screens, a loopback cluster in `test:host` and `test:web`
(the board and the screens, a count at its lower bound), the error-path goldens of
`apps/mcp-server/test/__golden__/error-paths-c8` and a medium cluster's request counts
(`apps/mcp-server/test/__golden__/request-counts-c8.json`).
