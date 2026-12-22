# Reference

Every tool, toolset and the most common settings of the Pulse MCP server. The full list of
environment variables is in [Operations](operations.md#environment-variables).

## Tools

Tool inputs are strict: an unknown or misnamed parameter is refused with the list of valid
ones, so a misspelled filter cannot widen the answer to the whole engine.

### Engine module (`engine_*`)

BPM operations across these domains (`category`): `engines`, `process-definitions`,
`process-instances`, `tasks`, `external-tasks`, `messages-signals`, `deployments`, `incidents`,
`jobs`, `history`, `migrations`, `batches`, `process-numbers`, `screens`. Highlights:

- **Engines:** `list_engines` (each with its `dialect`), `engine_status` (one engine's triage:
  findings, counts, definitions and incident groups per process, its verdict by `ENGINE_HEALTH_*`;
  every dialect)
- **Process definitions:** `list_process_definitions`, `get_process_definition_xml` (every dialect)
- **Process numbers**, every version of a key in every tenant (`tenants`) or one (`tenantId`):
  `engine_process_stats` (now: running, open root incidents, with incident, jobs without retries,
  open tasks, started and ended in 24 h; per day or hour of a `timeZone` (a bare date: its day), at
  most 48 buckets: started, ended and ended per end event, the median and P90 duration overall and
  per end event, unknown past 50,000 instances; an explicit `from` cut down, `to` up to a whole
  minute or now (`range.cut`), one build per engine at a time) and `engine_activity_counts` (per
  activity the diagram counts, open user tasks and the oldest, each kind's latest incident,
  decorations; `version` counts one number on one diagram). Both read Camunda 8 too, `null` where
  [their rows](camunda8.md#what-a-server-offers) say. A figure is a count,
  `{ atLeast }` where history may be removed (`history.keptFrom`) or a cluster stopped counting,
  `null` where none is written (`history.recorded`); a cluster's open incidents, jobs without
  retries and open user tasks name theirs (`now.incidentsAtLeast`, `now.failedJobsAtLeast`,
  `now.openTasksAtLeast`, an activity's `failedJobsAtLeast` and `openTasksAtLeast`). No XML
  (`definitionId` names it): a page loads in 3 calls, each kept 30 s per caller, on Camunda 8 per
  engine
- **Process instances:** `start`, `list`, `inspect_process_instance` (where one instance waits and
  why, running or ended, by id, business key or definition key; Camunda 8 too, with
  [what it reads](camunda8.md#what-a-server-offers)), `delete`, `modify`,
  `set_*_suspension`, `get_activity_instance_tree` (admin, the ids `modify` takes), variables
  (`get_process_instance_variables` reads Camunda 8 too, an ended instance's as well)
- **The contract's variable change:** `change_variable` (every dialect) sets one variable in a
  running instance's own scope, its value JSON text with every digit: Camunda 7 keeps the type the
  variable has, a cluster whose profile takes writes keeps none. A value goes back in the form it
  was read: a read's `valueJson` unchanged, a Long's digit string without quotes
- **The contract's cancel:** `cancel_process_instance` (every dialect, admin, plans first) cancels a
  running root instance with the instances it called and takes a reason for the audit line; a
  called instance is refused, naming its root, where `delete` cascades on Camunda 7
- **User & external tasks:** `list/get/claim/unclaim/complete`, `list_external_tasks`,
  `set_external_task_retries`
- **Incidents & jobs:** `list_incidents`, `resolve_incident` (custom incidents; the engine's
  `failedJob`/`failedExternalTask` clear by a retry), `retry_incident` (every dialect: its job's or
  external task's retries to 1, a copy's root cause; on a cluster whose profile takes writes its
  job's retries, then its resolution), `format_incident_issue` (every dialect, a
  cluster's [stacktrace from its error text](camunda8.md#what-a-server-offers)), `list_jobs`,
  `get_job_stacktrace`, `set_job_retries`
- **History, migrations & batches:** `query_historic_*` (ISO 8601 dates; incidents incl. resolved
  ones, which the engine records at history level FULL only: below it, a history query by incident
  that finds nothing is refused while the engine holds open incidents its history lacks),
  migration tools; batch tools return a queued `batchId` that `get_batch` follows
- **Lists:** one page as `{ items, totalCount, hasMore, nextOffset? }`, `maxResults` ≤ 100;
  variable reads cut values over 2000 characters (`truncated: true`); the runtime reads'
  `variableName` returns one whole (history values stay cut); the server instructions state this
  paging contract, the shared filters and the variable shape once instead of on every tool
- **Variable writes:** a value that is or holds a number that is not finite (`1e400`, beyond the
  range of a double, reads as Infinity) fails the call before anything is sent, since JSON would
  carry it as null; a variable of type String with the digits as text keeps such a number, a Json
  or Object value sent as JSON text keeps it too. An integer beyond ±2^53 reaches the engine whole
  as a string with type Long, the form the reads return, and inside a Json or Object value sent as
  JSON text; as a JSON number, also inside a Json or Object value given as parsed JSON, it arrives
  rounded, since the MCP SDK parses a call before the server sees it. The server instructions ask
  for the string and the JSON text
- **View:** `open_cockpit`, the operations cockpit and the module's one view: `view` opens it on the
  overview (default; a row per process, a key in two tenants two), the landing (`landing`, without
  `engine`: engines and boards, the [web app](../web/index.md)'s `/app`), the incidents (a card per
  process), a failure cluster, a process (a key in one tenant: `tenantId` as on the screens), its
  instances (an exact `businessKey` and `variables` read the screens' list), an instance, an incident, the jobs (a key's in every tenant; `onlyTenant` one tenant's
  by its id, null those in none) or a history, its facts as compact JSON; `tenantId` names a process
  instead, as on the screens (their jobs too). A process reads its versions in its tenant, and lists
  its runs there where its key is in other tenants too (its feeds' `onlyTenant`, which the tool
  takes on the jobs alone): **Running** what runs at each element now, every version summed onto its
  latest diagram, **Throughput · 30 days** what its instances started in 30 days passed, from the
  history
- **Boards:** with `ENGINE_BOARDS_DIR`, `list_engines` names them, `open_cockpit` (`view` `board`,
  its id) shows one, built by `engine_board_data` ([Boards](boards.md), [Camunda 8](camunda8.md))
- **Screens and boards as JSON** (`screens`): `engine_get_screen` (`screen` `engine`; `process` with
  `processDefinitionKey`, `tenantId` (without it none, else the key's first tenant by id) and
  `version`; `instance` with `processInstanceId`; `instances` with `scope`, `processDefinitionId`
  (a version's id, on Camunda 8 a number) or `processDefinitionKey` and `tenantId` (a process
  across its versions; the whole engine without either), `activityId`, `businessKey`, `variables`
  ([below](#variable-conditions)) and `after`,
  a Camunda 7 list naming its history's gap (`historyGap`); `find` with `text`; `incidents`, open
  root incidents, narrowed by `processInstanceId`, `activityId`, `incidentType`,
  `incidentTimestampAfter` and `incidentTimestampBefore` as `engine_list_incidents` takes them,
  the processes' counts on the whole engine's unfiltered first page alone; `jobs`, open jobs
  (`failedOnly`: those without retries) with both counts, `activityId` and `processInstanceId` (a
  narrowed list holds no start event's job); `tasks`, open user tasks, the oldest first, with their
  count, `activityId` and `processInstanceId` (`part`: the rows may miss some), each with a version
  or a process as `instances` takes them and `after`; and `causes`, open root
  incidents by process and cause from the newest 2,000 (a cluster's 1,000), lower bounds past
  them, by `processDefinitionKey`, `tenantId`, `activityId`, `incidentType`,
  `incidentTimestampBefore` and `messageSignature`, a cause's incidents by `after`) and
  `engine_get_board` return a web app screen's or a board's JSON form, `{ formatVersion, data }`,
  for `@miragon/pulse-blocks`; data only, every dialect, by the web app's and the cockpit's
  builders, kept 30 s per caller, a cluster's screens for everyone (the engine's processes,
  incidents, jobs, tasks and a list's process until a write), an instance's not

### Variable conditions

`engine_get_screen` (`screen` `instances`) and `engine_open_cockpit` (`view` `process-instances`)
take `variables`, up to 5 conditions that all hold, each `{ name, operator, value, as? }`:
`operator` `equals`, `notEquals`, `like` (`*` a wildcard), `greaterThan` or `lessThan`. Without
`as` (`text`, `number`, `boolean`, `date`, `null`) the value picks the type: `"1001"` compares as a
number, digits stored as text need `as: "text"`, a date `as: "date"` and an offset. _"Which running
instances of `order-handling` have `orderNo = "A-1001"`?"_ is
`{ "screen": "instances", "scope": "running", "processDefinitionKey": "order-handling", "variables": [{ "name": "orderNo", "operator": "equals", "value": "A-1001" }] }`.

- **Camunda 8:** `like` matches string values only; `greaterThan`, `lessThan` and dates are refused
  with `REFUSED_CONDITION` before anything is read.
- **Camunda 7:** conditions read the history's variables of every instance in the version or
  process, so the server guards the engine: without `processDefinitionId` or
  `processDefinitionKey`, or past 3 conditions, it refuses the list (`REFUSED_CONDITION`); it reads
  one such list at a time per engine and stops counting at 5,000, a lower bound (`atLeast`). The
  editors count exactly. The cockpit says it searches one tenant and whole business keys.

The chat's cockpit shows conditions as removable chips; its key list adds one (`=`, `≠`
or matches). No allowlist limits the names: `like` and `notEquals` can probe a value, which
`engine_get_process_instance_variables` reads already.

### Toolsets

A module with toolsets runs exactly one per boot, chosen by a suffix in `MCP_ACTIVE_MODULES`
(`engine:operations`) and stated in the boot log. Without a suffix the default
fails closed: the read-only toolset on an unauthenticated server, the standard one under
OAuth. `admin` is never implied (only naming it grants it), and an empty (`engine:`) or
unknown suffix warns and falls back to read-only, even under OAuth.

| Toolset             | Surface                                                                                                                                                                                                                                                                     | No-suffix default |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `engine:read-only`  | Queries only (`list_*`, `get_*` except `get_batch` and `get_activity_instance_tree`, `query_*`, `inspect_process_instance`, `engine_status`, incl. `engine_list_engines`): monitoring without writes                                                                        | without OAuth     |
| `engine:operations` | Read-only plus day-to-day writes: start instances, claim/assign/complete tasks, variables, job and external-task retries, resolve incidents, correlate messages                                                                                                             | with OAuth        |
| `engine:admin`      | Everything: adds delete/modify/suspend with `get_activity_instance_tree`, migrations, batch retries, `throw_signal` (engine-wide broadcast), the external-task worker protocol (`fetch_and_lock`, `complete_external_task`, `handle_external_task_failure`) and deployments | never             |

`engine_create_deployment` additionally needs `ENGINE_ALLOW_DEPLOYMENTS=true`: deploying a BPMN or
DMN runs code inside the engine JVM (JUEL expressions, scripts). The full surface is
`MCP_ACTIVE_MODULES=engine:admin` plus that flag. Without an OAuth provider a toolset above
read-only fails the boot unless `MCP_ALLOW_UNAUTHENTICATED_WRITES=true` allows it: only where
trusted callers alone reach the server, or a gateway in front terminates auth, which it cannot
see.

A destructive write (`destructiveHint: true`) or a bulk one (a list of targets), every admin write
but suspension, and `correlate_message` with `all: true` answer a call without `planToken` with
their plan (requests, targets, engine, environment) and a token the server signs (`MCP_PLAN_KEYS`),
sending nothing; the same arguments plus that token, from the same caller within 5 minutes, write,
each time: the server spends no token ([Operations](operations.md#observability)). A token for
another plan, engine or caller, an expired or an altered one is refused (`PLAN_TOKEN_*`). A client
that declares form elicitation on a 2026-07-28 request is asked to run the plan within the call
instead (`input_required`, the token its request state): the person's yes writes, their no answers
`declined` with the plan.

The widgets follow the toolset: an action button whose tool the toolset drops (retry, resolve
incident, complete task, edit variable, suspend, cancel) is hidden, not disabled: the default
anonymous deployment shows no write buttons.

## Configuration

The most common variables. See [Operations](operations.md#environment-variables) for the full reference.

| Variable                                               | Default                             | Description                                                                                                                                                                          |
| ------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PORT`                                                 | `8400`                              | HTTP port the MCP server listens on                                                                                                                                                  |
| `MCP_ACTIVE_MODULES`                                   | all, read-only                      | Comma-separated modules (`engine`), each with an optional [toolset](#toolsets) suffix; no suffix = read-only, under OAuth the standard toolset                                       |
| `MCP_URL`                                              | —                                   | Public base URL: advertised URLs, the `Host`/`Origin` accepted (else localhost only), the origin the views load Geist from (`/fonts/…`); OAuth tokens carry `<MCP_URL>/mcp` in `aud` |
| `MCP_OAUTH_*`                                          | —                                   | One OAuth provider's variables protecting `/mcp`, the only caller identity (see [Operations](operations.md#security))                                                                |
| `ENGINE_ALLOW_DEPLOYMENTS`                             | `false`                             | `true` registers `engine_create_deployment` under `engine:admin`: code execution in the engine JVM; empty = unset, any value but `true`/`false` fails the boot                       |
| `ENGINE_BASE_URL`                                      | `http://localhost:8410/engine-rest` | Single-engine REST base URL                                                                                                                                                          |
| `ENGINE_ID`                                            | `default`                           | Id of that engine: the per-call `engine` selector and the name the cockpit shows                                                                                                     |
| `ENGINE_FLAVOR`                                        | `camunda7`                          | Vendor of that engine (`cibseven`, `operaton` or `camunda7`): picks its cockpit links and product name                                                                               |
| `ENGINES_JSON` / `ENGINES_FILE`                        | —                                   | A profile file of several engines (see [Multi-engine](#multi-engine)); replaces the single-engine variables                                                                          |
| `ENGINE_DEFAULT`                                       | —                                   | Where a call without `engine` routes; beats the file's `defaultProfile`; must name a profile, else the boot fails                                                                    |
| `ENGINE_COCKPIT_URL`                                   | derived                             | Cockpit web base for jump-out links                                                                                                                                                  |
| `ENGINE_AUTH_TYPE`                                     | `none`                              | `basic`, `bearer`, `passthrough`, or `none` of the single engine; a profile states its own `auth`                                                                                    |
| `ENGINE_USERNAME` / `ENGINE_PASSWORD` / `ENGINE_TOKEN` | —                                   | Credentials for `basic`/`bearer`; `passthrough` forwards each caller's bearer token (trusted single-audience setups only: the engine could replay it against this server)            |
| `ENGINE_REQUEST_TIMEOUT_MS`                            | `30000`                             | Per-request deadline in ms for engine calls; a hung engine fails the tool call with a timeout error                                                                                  |
| `ENGINE_BOARDS_DIR`                                    | —                                   | The directory of the server's board files (`*.board.json`), read at startup ([Boards](boards.md))                                                                                    |

### Multi-engine

The server can route to several engines: CIB seven, Operaton and Camunda 7 mixed in one fleet,
Camunda 8 clusters beside them, which take the retry of an incident, the change of a variable and, under `admin`, the cancel of a root instance. Describe them in one profile file, the format of the CLI
and the editors (`@miragon/pulse-profile`), inline in `ENGINES_JSON` or as a path in `ENGINES_FILE`
(which wins). It replaces the single-engine variables, which the boot then names as ignored:

```json
{
  "defaultProfile": "prod-a",
  "profiles": {
    "prod-a": {
      "url": "http://engine-a:8410/engine-rest",
      "flavor": "cibseven",
      "environment": "prod-eu",
      "auth": { "type": "basic", "username": "svc", "passwordEnv": "ENGINE_SECRET_PROD_A" }
    },
    "prod-b": {
      "url": "http://engine-b:8410/engine-rest",
      "environment": "prod-us",
      "readOnly": true
    }
  }
}
```

A profile's name is its engine id: the per-call `engine` selector, an enum of the engines of a
tool's dialects, and the name the cockpit shows. `url` is the REST root; `flavor` (`cibseven` |
`operaton` | `camunda7`, default `camunda7`) selects the cockpit-link routes and display name, and `camunda8`
names a cluster ([Camunda 8](camunda8.md)). `cockpitUrl`, `timeout` (it beats
`ENGINE_REQUEST_TIMEOUT_MS`) and `readOnly` (no tool writes to that engine; a cluster's profile
is read-only unless it says `false`, and a cluster writes only on a server with OAuth, with the
grants of the server's [one client](camunda8.md#one-client-per-server)) are optional. Each
profile signs in on its own (`none`, `basic`, `bearer`, `passthrough`; a cluster `none`, `basic` or
`clientCredentials`), and a secret never sits in the file: `auth.passwordEnv`, `tokenEnv` or
`clientSecretEnv` names the variable that holds it, and the server reads only names that start with
`ENGINE_SECRET_`. Whoever may change the file reaches those variables and the URLs.

A call routes to its `engine` argument, else to `ENGINE_DEFAULT`, else to `defaultProfile`, else to
the only profile, else fails with `ENGINE_NOT_SELECTED`; a default that names no profile fails the
boot, and a tool refuses a default of a dialect it does not read (`ENGINE_DIALECT_NOT_SERVED`). The
server `instructions` state it once. A profile the server cannot use (an unknown key, an unset
variable, a literal secret, `headers`, a process engine name, a person's login (`oauth`), client
credentials on the Camunda 7 REST API, which Pulse for VS Code, Pulse for Orca and the CLI take, a
URL with credentials) is refused on its own: the boot warns, `engine_list_engines` lists it under `refused` with the reason,
and a call to it fails with `ENGINE_PROFILE_REFUSED`, also as the default, never rerouted. The boot
fails only when the file gives no profile, none is usable or a default names no profile.

With several engines, the cockpit landing lists every engine with its live health in words (open
incidents, empty, unreachable, loading), read from the engine itself; a refused one reads "profile
refused", counted apart from an unreachable one, and opening it says why at once, as its view's one
state and without Try again, since only whoever runs the server can fix it. An engine that answers
the server's login with HTTP 401 reads "credentials rejected", with 403 "access denied": it runs, so
neither the landing nor the cross-engine view calls it unreachable; the latter counts it apart, both
give it a refused profile's warning tone, and its overview names the status. An engine's dot, there
and in the cross-engine view, has the tone of the engine overview's verdict (ok, warning, critical),
so one open root incident below the thresholds is a warning, not an alarm. With two engines or more
the cockpit offers the cross-engine view: each engine's health, its job backlog and which processes
run where, read from every engine itself, as counts, never a ranking of the engines. `environment`
groups the engines: the landing lists them under their environment, the engine switcher and
`engine_list_engines` group them, and every engine view names the environment as a chip ("PROD")
next to the engine, write confirmations included. With [boards](boards.md) the landing lists them
under the engines and shows with one engine too. Full walkthrough in [Operations](operations.md).
