# @miragon/pulse-c8-core

The core of Pulse's Camunda 8 dialect family: the reads of a Camunda 8 cluster (8.9 and newer,
SaaS and Self-Managed) through the Orchestration Cluster REST API (`/v2`), mapped onto the read
models of `@miragon/pulse-engine-core`, the engine contract every dialect implements, the wire
rule of a write (`C8Writes`) and the writes a cluster takes so far, the retry of an incident's
job, the change of an instance's variable and the cancel of a root instance (`C8Commands`), which
the C8 adapter sends for the editors and the engine module for the model's `engine_retry_incident`,
`engine_change_variable` and `engine_cancel_process_instance`. Three surfaces run it, each over its own wire on `@miragon/pulse-http` and in its
own words: the C8 adapter of the editor hosts (`packages/connectors/c8/c8-adapter`), the MCP
server's engine module (`@miragon/pulse-engine-connector`, whose `src/lib/engine` alone imports
it, for every read of a cluster: the boards, the web app's screens, the chat's cockpit and the
model's tools, for the judgement of a cluster's status, for an instance's inspection and for its
writes:
[Camunda 8 on the server](https://miragon.github.io/pulse/mcp/camunda8)), which is why it is
published, and the Pulse CLI, which bundles it for `pulse ping`, `pulse status`, `pulse inspect` and
`pulse wait` on a cluster ([Engines](https://miragon.github.io/pulse/cli/engines#camunda-8)). Below
1.0, pin the exact version and update all `@miragon/pulse-*` packages together.

Thomas Heinrichs wrote these readers, the REST client and its query rules, the runtime and the
translation of its failures for Pulse for VS Code in
[#543 feat(vscode): read Camunda 8 on SaaS and Self-Managed](https://github.com/Miragon/pulse/pull/543);
they left the C8 adapter for this package so that every surface that reads Camunda 8 runs the same
reads and gives one failure the same kind.

## What it holds

- **The runtime (`C8Runtime`).** `C8Runtime.over(transport, { wordsOf })` answers the engine
  contract's `ProcessRuntime` read-only over a surface's transport: the version floor (8.9) before
  every question, then the question's reader; `refusedVariableConditions()` names `ordering` and
  `date`, no migration planning, no bulk operation. A failure becomes a `RuntimeError`: one of
  c8-core's own (a refused condition) passes as it is, any other gets its kind from
  `C8Failures` (a cluster below the floor `misconfigured`) and its message and hint from the
  surface's `wordsOf(error, kind)`, so each surface names its engine in it as it does elsewhere.
  That option differs from the `failureOf` of c7-core's `C7Runtime`, which builds the
  `RuntimeError` itself: here c8-core decides the kind and builds the error, and `wordsOf` only
  words it, so one failure has one kind on every surface. A runtime given the call under way
  (`currentCall`, the MCP server's tool call) also reads each count once for every read of the
  call it was built in that asks for it (`OneCallClient`: a process's versions search, the process
  and version statistics, a version's element statistics, a count of instances, incidents, jobs or
  open user tasks by the same filter), the first read's answer while it holds; a read that fails is forgotten, and each
  read that waited on it reads once itself, as it would have without the share (`SharedReads`).
  The versions a page of incidents falls in are named from a versions search of their process that
  a read of the call asked for, answered or still out, never read again by their keys or in a
  search of their own; where no read of the call asked for one, where it failed, or where it lacks
  a version deployed since, they are read as without it. A read from outside that call (the runtime
  kept into a later call, or read outside any) and every read of a runtime built outside any call
  share no count and read it anew, so a runtime kept across a write or a seeding never answers a
  later read from an earlier call's count. A runtime without it, an editor host's one per
  connection, keeps no count, which would go stale there. `part()` gives a part of the runtime's
  call a runtime of its own over the same counts and caches (the version floor, the diagrams, the
  definitions' names): a part shares every answer the others read, names when the oldest count it
  took from another part was sent (`sharedSince()`, so what it builds can age from that read), and
  where it waited on another part's read that failed, it reads once itself, as a runtime of its own
  would (the names of versions it waited on together, through one search where they are more than
  eight); the asks of one part share its own read's failure too.
- **A cluster's jobs (`searchJobs`, `countJobs`).** The contract's jobs, which engine-core
  admitted beside Camunda 7's answer by its rule
  ([#841](https://github.com/Miragon/pulse/issues/841), J3), read the jobs of every kind through `POST /jobs/search` by c8-core's `JobFilter`, the
  contract's whose element may also be `null`: a process by its BPMN process id with its tenant
  (`null` the cluster's `<default>`), a version, an instance, an element (`null` for the jobs that
  name none, `elementId $exists: false`) and `withoutRetries`. 8.9's exporter for Elasticsearch and
  OpenSearch clears the element of a job it writes `FAILED`, `ERROR_THROWN` or `RETRIES_UPDATED` in
  the batch that created it, so there an element's search and count leave such a job out: where a
  version counts jobs without an element, the count at each of its elements is a lower bound, which
  its caller marks (decision 5 of #841). H2 and 8.10 keep every job's element. A job is open while
  it has no `endTime` and its state is not `ERROR_THROWN`: the exporters set `endTime` on
  `COMPLETED` and `CANCELED` alone, and an `ERROR_THROWN` row is done or waits behind its incident,
  which the incident reads show. Without retries is open at 0 retries or below (`retries $lte 0`, a
  worker may fail a job with negative retries), so neither a canceled instance's job, which keeps 0
  retries in `CANCELED`, nor one failed with retries left (`hasFailedWithRetriesLeft`) is among
  them, while a `MIGRATED` one is. The rows come fewest retries first, then by key, an order 8.9 and
  8.10 both sort by and which is total, though not by time, paged by the cluster's cursor. Each
  names its instance, its element where the row holds one, its retries left (a negative count as 0),
  the worker's message and its creation, and its version through the `DefinitionRefsCache` the
  incidents use; a row whose version the cluster does not answer, gone or not yet exported (as on
  Elasticsearch right after a deployment), or that names none (a job Operate 8.7 imported, on 8.10),
  is left out and the page filled from the next pages, at most 100 skipped a page, as the incident
  search does (`RefilledPages`). The count is the search's total without a row, a lower bound past
  10,000 (`atLeast`), the rows the search leaves out among it. A version or instance key that cannot
  exist finds and counts none without a request. Like a count of instances or incidents, a count
  of jobs is shared within a call.
- **A cluster's open user tasks (`searchOpenTasks`, `countOpenTasks`).** The contract's open
  tasks, which engine-core admitted beside Camunda 7's answer by its rule
  ([#841](https://github.com/Miragon/pulse/issues/841), U1), list and count the open Camunda user
  tasks through `POST /user-tasks/search` by the contract's `TaskFilter`: a process by its BPMN
  process id with its tenant (`null` the cluster's `<default>`), a version, an instance and an
  element, each by the field 8.9 matches exactly, one shape on 8.9 and 8.10. A task is open in the
  six states an instance's waits ask for (`CREATING`, `CREATED`, `ASSIGNING`, `UPDATING`,
  `COMPLETING`, `CANCELING`), so counts and waits agree, never `COMPLETED`, `CANCELED` or `FAILED`.
  The rows come oldest first (`creationDate` ascending; the search sorts by no key, so tasks created
  in the same instant keep the cluster's order), paged by the cluster's cursor. Each names its
  instance, its version from the row itself (key, process, version number, tenant and process name,
  no read and no row left out), its element and the task's name as the element's, its creation,
  priority, assignee, due and follow-up dates, never candidate groups, users or a form (decision 12
  of #841). The search never lists a job-worker user task: a user task drawn without
  `zeebe:userTask` runs as a job of the type `io.camunda.zeebe:userTask` and the kind
  `BPMN_ELEMENT`, which 8.10 still runs. So the count adds to the search's total the open
  job-worker user tasks of the same scope, by the same fields, open as a job is (`JobWorkerTasks`,
  one jobs count without a row), as Camunda 7 counts every user task (decision 10 of #841, U2):
  a lower bound past 10,000 where either total stops (`atLeast`), each count shared within a call,
  so a count and a page of the same scope read the job-worker tasks' count once. One whose job ran
  out of retries counts here and among its process's jobs without retries alike, since both
  filters admit it (`test/c8-runtime-tasks.test.ts`). Where the scope holds such a task, every
  page of the search says it holds a part (`part`): the Camunda user tasks, oldest first, the
  job-worker ones left out. A version or instance key that cannot exist finds and counts none
  without a request. On 8.10 a client without the `READ_USER_TASK` grant reads fewer tasks or none,
  not a refusal. The `UserTaskView` an instance's waits read
  carries the same fields where the cluster answers them, so a user task wait names its task's
  key, creation and priority (`taskId`, `createdAt`, `priority`), and an instance waits at a
  job-worker user task as at a user task (`userTask`), never as at a worker's task: its assignee
  and its due date come from its job's headers (`io.camunda.zeebe:assignee`,
  `io.camunda.zeebe:dueDate`, an instant as an ISO timestamp in UTC, a zone's name after it
  dropped, none where it is no instant), its key and creation are its job's (the key Tasklist named
  such a task by, the creation none before 8.9), and it names no priority, since a job's priority
  on 8.10 orders the workers' activations, not the task.
- **An instance's own variables (`getInstanceVariables`).** The contract's read, which engine-core
  admitted beside Camunda 7's answer by its rule ([#841](https://github.com/Miragon/pulse/issues/841),
  M2): `POST /variables/search` by the instance's key as the scope (`scopeKey`), so a variable
  local to an element is never among them, every page by the cluster's cursor and past 10,000 a
  `PastTheCapError`, beside the instance's GET, which tells an unknown instance (none) from one
  without variables. Each is a variable of the instance scope with its value as the search answers
  it: past the preview the secondary storage keeps of any value (its own setting, 8,191 characters
  by default, 4,000 on Oracle) the preview, which may be no JSON, and `truncated`.
  With a name the search also filters by it and asks for whole values (`truncateValues=false`,
  8.9 and later), so a variable read by its name is never cut. A key that cannot exist reads none
  without a request.
- **The kind of a failure (`C8Failures`).** `C8Failures.kindOf` is the one rule from a
  `CamundaFailure` to the contract's failure, total over the statuses, the transport's reasons and
  the token's troubles: 401 `unauthorized`, 403 `forbidden`, a redirect and a 404 `misconfigured`,
  any other status `engineFailure`; no answer `unreachable`, an answer above the cap or no JSON
  `unexpectedResponse`, a request the transport refuses or a login it cannot send
  `misconfigured`; a token by its trouble. An error the transport copies no fields of is
  `unexpectedResponse`. c8-core words what holds on every surface itself, the surface's hint
  first: a 403 that names missing secondary storage says that the cluster has nothing to read,
  followed by the `tail` of the surface's words where it gives one (the server's `(engine c8)`),
  and a 404 that names no missing resource gets the hint that the profile's url must be the
  cluster's REST root and end in `/v2`.
- **A write (`C8Writes`, `C8WriteFailures`).** `new C8Writes(transport, wordsOf).send(write)`
  sends one write through the transport's `write`: its method, path and body as text (so a number
  past 2^53 keeps its digits) and the permission it needs. c8-core retries nothing, a 503
  included; only the transport sends a write once more, after a 401 when its credential renewed,
  which applied nothing. A transport without `write` (a wire that only reads) fails before anything
  leaves, as a connection that only reads does (the transport's `refused-write`), both
  `unsupported`. `C8WriteFailures.of` is the one rule of a write's failure, total like
  `C8Failures.kindOf`, and says whether the write may have applied: 400, 409 and a 404 that names
  the missing resource `rejected`, nothing applied; the cluster's 403 `forbidden`, its hint naming
  the permission the write needs (a token endpoint's 403 keeps the surface's hint); the
  cluster's own 503, which its gateway titles `RESOURCE_EXHAUSTED` (backpressure) or `UNAVAILABLE`
  (no partition, leader or broker to take the command) before a broker took it, not applied (a
  broker's connection cut after that is its 502); any other status from 500 on (a 504 when listeners
  outrun the request's time, a 503 of a proxy, which may have lost the cluster after it handed the
  write on), a connection lost or a deadline after sending, and an error the wire copies
  no fields of may have applied, as does a failure that can come after sending (a deadline, a lost
  connection, an answer past the cap or of no JSON) on a wire that leaves `mayHaveApplied` out. The
  failure is a `C8WriteError`, a `RuntimeError` with `mayHaveApplied`, worded by the surface as a
  read's failure is; where c8-core decided that the write may have applied, its message says so
  after the surface's words ("The cluster may have applied the change, so check its state before
  you try again."), and where the wire said so, the wire's own words do.
- **The commands (`C8Commands`).** `C8Commands.over(transport, { wordsOf, operationReference })`
  answers engine-core's `IncidentRetries` with the meaning it has on Camunda 7 (#842, W2 (a)): the
  failed job runs again once a worker activates it, and exactly that incident closes. On a
  transport without `write` it fails `unsupported` before it asks anything. Then, after the version
  floor, it reads the incident (`GET /incidents/{key}`) and rejects one that is not open (unknown,
  resolved, pending) or is of no `*_NO_RETRIES` type with a job (`JOB_NO_RETRIES`,
  `EXECUTION_LISTENER_NO_RETRIES`, `TASK_LISTENER_NO_RETRIES`, `AD_HOC_SUB_PROCESS_NO_RETRIES`,
  `IncidentTypes.retried`): "fix its cause, then resolve it in Operate". It sets the job's retries to 1
  (`PATCH /jobs/{jobKey}`, `{"changeset":{"retries":1},"operationReference":…}`) and resolves the
  incident (`POST /incidents/{key}/resolution`, `{"operationReference":…}`), one reference minted
  per retry by the surface in both bodies, each request through `C8Writes` with the permission
  `UPDATE_PROCESS_INSTANCE`, so each failure takes that rule's kind. Raising the retries alone
  leaves the incident open, and the cluster refuses to resolve it before, so the two are not one
  write: when the resolution fails after the job update, the error says that the job's retries are
  1 and the incident may still be open, and it may have applied. The incident's read is the
  search's, which lags behind the cluster: a resolution answered with a 404 that names it says the
  incident was resolved already and only its job's retries were set, refresh rather than retry. Paths and bodies as 8.9.28's and
  8.10.9's specs give them; `operationReference` since 8.8. They answer `VariableChanges` too
  (#842 S9): one variable, set in the instance's own scope and never one around it
  (`PUT /element-instances/{key}/variables` with the instance's key, `local: true` and the minted
  reference), its value the JSON text as the caller wrote it, so a number past 2^53 keeps every
  digit. A change that names a type is refused, since a cluster keeps none, and so are a blank
  name and a value that is no JSON, before anything is asked. It reads the instance first and
  rejects one the cluster does not know or that ended: a probe on 8.9.28 and 8.10.9 found that a
  key of a partition the cluster lacks answers 503, never 404. The write then takes `C8Writes`'
  kinds, a 404 that names the instance saying it ended since the search showed it running. They
  answer `InstanceCancellations` too (#842 S8): a blank reason is refused before anything is asked
  (the cluster keeps no reason, so the surface records it), then the instance is read and one the
  cluster does not know or that ended is rejected, and so is a called one, naming its root
  (`rootProcessInstanceKey`, else its caller), which the cluster would refuse with 409; then
  `POST /process-instances/{key}/cancellation` with `{"operationReference":…}` through `C8Writes`
  with the permission `CANCEL_PROCESS_INSTANCE`. A probe on 8.9.28 and 8.10.9 found 204 for a
  running root with or without a body, 409 `INVALID_STATE` naming the root for a called instance,
  404 for an ended or unknown key of a partition the cluster holds, 503 for one of a partition it
  lacks, 403 naming the permission, and the cancelled root and its incidents shown terminated and
  resolved some 300 ms later on H2; a cancel of a root ends what it called.
- **What a caller names (`Keys`, `PageCursors`, `IncidentTypes`).** A surface checks what a caller
  typed by the rules the readers apply before they ask: `Keys.isKey` whether a value is a key, a
  Java long, so a version's id on a cluster is its numeric `processDefinitionKey`, never its BPMN
  process id, which the readers take for no version and find nothing by; `PageCursors.holds`
  whether a cursor is one a search handed out, since the readers start any other at the first
  page; `IncidentTypes.holds` whether a type is one a supported cluster names (`WORDS`, the error
  types of 8.10.9's incident search, 8.9.28's and `SECRET_RESOLUTION_ERROR`, `FROM_8_10`), since a
  cluster answers any other with 400, 8.9 that one too; `IncidentTypes.of` the types a cluster of a
  version names, its version as the floor read it (8.9's without `FROM_8_10`, a version it cannot
  read every word), so a surface refuses 8.10's type on 8.9 before the search, at no request more;
  `IncidentTypes.retried` whether a retry takes an incident of a type, the one rule the commands,
  the server's cockpit and the editors' Retry read (#842 S6), so none offers a retry the commands
  refuse, an `UNHANDLED_ERROR_EVENT` of a job among them.
  The incident search itself sends any word of the cluster's shape, so a type a later version adds
  reads as that version answers it.
- **The transport port (`src/port`).** `CamundaTransport` is what a surface hands the REST client:
  `get` and `post` resolve the JSON of an answer (read losslessly), `text` the text of one (a
  diagram's XML), each a read; `write`, which a wire that only reads leaves out, sends its body as
  text with the intent `write`. `failure(error)` reads a rejection of the transport
  as a `CamundaFailure`, fields only and no words: an error answer or a redirect
  (`answered`: its status, the problem's title and what it states, as the surface masked them),
  a request that got no answer or was never sent (`transport`: the reason and code of the
  transport's failure, a structural copy of `@miragon/pulse-http`'s `FailureReason`, and its
  `mayHaveApplied`, which a wire that writes copies: true only for a write that may have left,
  which the wire's words then say),
  or no token
  (`token`: the trouble, a structural copy of the OAuth client's `TokenFailureKind`, its status,
  code, problem, hold and cap; the token endpoint stays out). Each surface brings its own wire on
  `@miragon/pulse-http`, copies those fields and words its own failures; this package imports no
  transport. The C8 adapter's wire is `CamundaHttp` over its `CamundaWire`; the server's is
  `createC8Connection` of the engine module (`src/lib/engine/c8-connection.ts`), its words
  `src/lib/engine/c8-errors.ts`; the CLI's is `clusterTransport` over its own client
  (`apps/cli/src/api/camunda8-rest/transport.ts`), its words
  `apps/cli/src/api/camunda8-rest/failures.ts`. `CurrentCall` is how a surface names the call under way (an
  object per call, none outside any): the server's is widget-shell's `currentMcpCall`.
- **The REST client (`src/rest`).** `RestCamundaClient` has one method per call of `/v2` the reads
  need, and `CamundaViews` checks each field of an answer, so an answer of another shape fails as
  an `UnexpectedAnswerError`. A walk reads 500 rows a request, a search by its cursor and a
  statistics read by offset (on Elasticsearch a search refuses a page that ends past 10,000 rows,
  while the statistics answered every offset tried, over a few rows), up to 10,000 rows. A search
  by its cursor walks on to a page shorter than it asked for and never stops on a count: a row it
  read can leave its filter before the next page (an element instance that completes), and the
  count then no longer says how many rows are still to come. An instance's jobs come in pages one
  row larger than the keys of element instances or jobs one search names, 500 at least and so
  1,001 at most, so the one job most element instances hold ends the walk on its first page (8.9
  and 8.10 answer such a page whole and row for row as its pages of 500, on H2 and Elasticsearch
  alike; Elasticsearch fails one past 10,000 rows). An
  instance's lists say where a walk stopped (`truncated`), and a capped running count, which the
  statistics make exact, stays a lower bound where they hold more and where it has a time window,
  which the statistics know nothing of (a window is a range of `$gte` and `$lt` over `startDate`,
  `endDate` or an incident's `creationTime`; a filter's tenant is the searches' `tenantId`,
  `<default>` for none, and a tenant's capped running count reads that tenant's rows of the
  process statistics alone); every other walk, whose list in
  the contract carries no cut (the processes, a process's versions, the versions a call names, the
  statistics), fails past 10,000 rows as a `PastTheCapError` (`unexpectedResponse`), saying which
  rows, never a list that stops there. A search over keys asks for at most 1,000 at a time, as do
  the search for the latest versions of the processes a diagram's calls name (`latestOf`, by their
  ids, never every process of the cluster) and the search for every version of the processes whose
  latest version was deleted (`versionsOfEach`), each sending nothing for no id, since a cluster
  reads an empty `$in` as no condition. A call bound to a version tag asks for its process's
  versions with that tag, the tag a filter of the search (`versionsTagged`, never every version of
  the process), once per process and tag of the calling version's diagram. The element instance
  search takes no list of keys (8.9 and 8.10 refuse `$in` on `elementInstanceKey`, 8.9 an `$or`), so
  where more scopes of an instance's variables are older than its newest 10,000 steps than the walk
  has pages at most (`MOST_PAGES`, 20; `ScopeWalk`), those are read by walking its element instances
  in key order (`elementsUpTo`) up to the page that holds the last of them, 10,000 rows at most. 20
  or fewer, for which a walk could cost as many requests as their lookups, and any other scope it
  lacks are read by key. A lookup by key reads a
  404 with the title `NOT_FOUND` as none, and so a key the transport refuses as a path value before
  sending it (`.`, `..`, an empty segment); any other failure fails the read.
- **The readers (`src/reading`) and mappings (`src/mapping`).** One reader per question of the
  contract (definitions and versions, diagrams, element statistics, called processes, instances and
  their counts, an instance's detail and wait states, its own variables, incidents, jobs, variable
  names) and the version floor (8.9), each a class over the REST client (a process is listed, and a
  call bound to its latest version names it, at its newest version not deleted, `KeptVersions`:
  where the cluster marks only deleted versions of a process the latest, as it does once a deleted
  version's instances ended, one search per 1,000 such processes reads their versions; the incident
  search names the versions of a page's incidents it has not read yet by key where they are eight or
  fewer, all at once (`FewAtOnce`), else by one search of their processes' versions per 1,000
  processes, newest first (`versionsAmong`), since the definition search takes no list of keys
  (8.9 and 8.10 refuse `$in` and `$eq` on `processDefinitionKey` and an `$or` with 400): the walk
  stops at the page that holds the last of them, or after a page that leaves it with no more of
  them found than pages read (`VersionWalk`), so it costs at most one request more than their
  lookups, and those it did not list are read by key (`DefinitionLookup`); a row of the search is
  the lookup by its key, every version a search listed names later pages without a request, and a
  version deleted while its instances run is named as any other (both answer it, `DRAINING` or
  `DELETED`); readers of one version share its read, a page's incidents and a capped running count
  of that version alike (one `DefinitionRefsCache` a runtime); it fills a page from the cluster's
  next pages where it drops a row whose version the cluster no longer answers, skipping at most 100
  such rows a page before it fails in words (`PastTheCapError`): each refill that leaves a page
  short skips one at least, so a page costs at most 101 searches however its windows shrink, and
  100 rows are as many as the largest page a surface asks for, the server's tools and its status's
  scan 100, a board's list 50; it asks for an element as `elementId` and a type as `errorType`
  (`IncidentFilters`), none without a request for a type that is no word of the cluster's kind,
  upper case, digits and underscores, which the cluster would refuse or read as another word; its
  count is the search's total without a row, a lower bound past 10,000; an incident by its key
  (`GET /incidents/{key}`, which answers resolved ones too) is the open one as the search names
  it, none unless its `state` is `ACTIVE`; the definitions and versions count
  their open incidents, which the cluster never copies, with one incident search per process and
  per version that has an instance with incident, its total without a row, a lower bound,
  `incidentsAtLeast`, where the search stops counting; none for one without, which holds no
  incident; at most eight such searches at once, `FewAtOnce`, as an instance's detail reads its
  members; one that fails fails the read of the definitions or versions, so every surface that lists
  a cluster's processes, a board's engine and a process screen's versions included, fails with it;
  a key's versions with what each runs alone (`C8Runtime.listVersionRuns`, beyond the contract,
  [#941](https://github.com/Miragon/pulse/issues/941)) are the versions `listVersions` gives in the
  tenant without their open incidents: the versions search and the statistics, which a call shares
  with `listVersions`, and no incident search, for a reader that counts by what a version runs
  alone, as the engine module's counts per element, a process's numbers and the open user tasks'
  guard of a status of named processes do), and the mappings from the checked views onto
  engine-core's read models: a process a key in one tenant (`Tenants`: the cluster's tenant id, its
  default tenant `<default>` read as none, `tenantId: null`; the processes per key and tenant, a
  process's versions its tenant's, a call resolved in its caller's tenant as Zeebe resolves it,
  the incident count of a process by its tenant only where its key is deployed in more than one,
  so a cluster without tenants is asked as before), keys that are Java longs, page cursors, the
  BPMN text a reader needs, a diagram's elements by id with their tags and its Camunda user tasks
  (`zeebe:userTask`) among them
  (read in one pass over the tags and their attributes, in time that grows with the text, no tag
  of a text over 4 Mi characters; the tag reader is a copy of the board builder's, held equal by
  `scripts/xml-tag-readers.test.mjs`), and the root cause by engine-core's `RootCauses`.
- **A cluster's status (`src/status`).** `ClusterStatus.read` builds what `engine_status` answers
  of a cluster in Camunda 7's keys, for the named keys and the verdict's thresholds, so the MCP
  server and the CLI's `pulse status` write it once
  ([#841](https://github.com/Miragon/pulse/issues/841), slices J1 and L4). A surface hands it its
  reads (`ClusterStatusReads`: the runtime, through which it times what the cluster says it is, the
  list of processes, and a scan of the newest open incidents of the whole cluster or of one named
  process) and keeps its floors. A surface may hand it a status's processes apart (`processes`,
  owner decision 26 of #841), which it then reads instead of the list: the named ones alone, each
  one's versions and its statistics by version, whether the cluster lists any process asked only
  where none of them is deployed (a version not deleted, read up to the first, as the list counts
  one); else the whole cluster's, and past its cap of 10,000 rows those
  read (`C8Runtime.readProcesses`), marked `definitionsAtLeast` and named in `truncated`, beside the
  cluster's own count of its open incidents (one search of no row), which the total and the verdict
  then take. From the named keys, without blanks and each once, it judges
  once (`ClusterJudgements.judge`, which the server's verdict feed and cockpit count by too):
  a process counts at least the incidents scanned of it, and a process the list lacks yet adds
  its scanned incidents, each a lower bound then; the contract's verdict (engine-core's
  `Verdicts`) stands over the open root incidents and the findings, and where the cluster lists
  no process there is no verdict, no total and no finding. The incident groups go by process, a
  key in its tenant, and by the contract's cause (`IncidentCauses`), largest first, each message
  as the surface cuts an engine's message, with its root cause beside it where that says more than
  the message read flat (`RootCauses`), which a group's finding names, else that flat message: a
  surface that keeps each message whole (the CLI) names the root causes and findings of one that
  cuts it (the MCP server). The findings are worded as Camunda 7's; c8-core imports no other
  family's core, so the threshold sentence, how many groups get a finding and the cut of a message
  come in as options (`criticalRule`, `maxGroups`, `cutMessage`; the MCP server's cut is the one
  its cockpit cuts by, one line, cut after 300 characters with an ellipsis). The status lists the
  processes with instances or incidents and every named one, and gives `null` for what a cluster
  has no read for, each named in `unread`. A process's jobs without retries (`FailedJobs`, slice
  J5) are one count of its open jobs without retries, a key in its tenant, through the surface's
  count (`countJobs`, which the MCP server keeps on a floor), eight at once; a process whose row
  shows neither an instance with incident nor an open incident, the scan's included where it
  raised the row, counts 0 without a read. A count the cluster stopped at is a lower bound
  (`failedJobsAtLeast`); where a count failed, every row's is `null`, never 0. Its lists are whole;
  the surface cuts its rows, and where it shows the first ones alone (`shownRows`), only their
  jobs are counted, every later row's `null`. Its open user tasks (`StatusTasks`, slice U4) are
  one count of the contract's open user tasks, the job-worker ones among them, of the whole cluster
  or of each named key in every tenant, through the surface's count (`countTasks`, which the MCP
  server keeps on a floor), eight at once, summed, a lower bound where one is (`openAtLeast`);
  where a count failed they are `null`, and where the cluster lists no process `null` unread, named
  in `unread` beside the total. They are the tasks the cluster lists: a client without the
  `READ_USER_TASK` grant counts none of its Camunda user tasks, which decision 13 of #841 says as
  `null` at an element and a process, whose running versions the whole cluster's status does not
  read. A surface that counts a named process so passes its count of each named key
  (`countProcessTasks`, #941 call 2), which c8-core hands the key's rows and whether the status
  scanned an open incident of it (`NamedProcess`) and which may say `null`: decision 13's guard,
  whose one home is `ProcessTasks` (#941, owner decision of 2026-12-15). `ProcessTasks.ofNamed`
  counts the key in each tenant of its rows over its versions there and, where one runs, the
  newest one's diagram, read through the surface's reads or the runtime's own; `ProcessTasks.of`
  counts a process so over versions and a diagram a surface read. A tenant where a version runs
  counts 0 without a read where the diagram draws no user task and only its version runs, else
  what the cluster lists, `null` where it lists none of the tenant's tasks while a Camunda user
  task (one the diagram draws with `zeebe:userTask`, or an element it cannot tell, `kinds`) holds
  a running token in a version's element statistics; a tenant whose versions run nothing counts
  what the cluster lists of the key there, and a key without a row what the cluster lists of it in
  every tenant, `null` where none of its Camunda user tasks is listed while an open incident, that
  one or its row's (`troubledTenants`), or a task listed, shows its instances run. The MCP server
  counts `engine_status`' keys, `engine_process_stats` and `engine_activity_counts`' elements by
  it; the CLI counts its named keys by it over `StatusReads.over`. One `null` makes the status's
  tasks `null`, named in `unread`, never a count that leaves them out. The
  scan is `IncidentScans.walk`: the contract's incident search, newest first, 100 a page (the
  largest page the incident search's skip cap fills), 1,000 at most, the cut named in `truncated`,
  what it counts then a lower bound. Its options (`IncidentScanOptions`) set another `limit` and
  `page` size, each a safe whole number of at least 1 (else a `RangeError` before any read), for a
  surface that walks deeper or over a runtime of larger pages (Camunda 7's are 500); a cluster
  keeps pages of 100. On c8-core's runtime it reads the cluster's pages itself
  (`C8Runtime.scanIncidents`), so an open incident of a version the cluster answers with its 404
  stays in the scan apart (`gone`), under its own process id and tenant with its version unknown;
  `IncidentScans.incidentsOf` hands both newest first, and the status groups and counts them alike
  (owner decision 25 of #841): the groups sum to the total again. A surface that keeps no floor
  reads through `StatusReads.over(runtime)`: the runtime's processes (on c8-core's runtime also
  apart, `processes`), that walk of the whole cluster or of a named process in every tenant, its
  counts as they are filtered and a named process's open user tasks by `ProcessTasks.ofNamed`
  over the runtime's own reads (the CLI, on one runtime whose reads share one call for its run,
  slice L4, so it reads the guard's versions, diagram, row and statistics on every run).
- **One instance selected and inspected (`src/selection`, `src/inspection`).** Two modules, so that
  a caller that needs only the instance pays for no detail
  ([#963](https://github.com/Miragon/pulse/issues/963)); `engine_inspect_process_instance` runs
  both. `InstanceSelection.of` takes the instance a business key and a BPMN process id select over
  the contract's instance search alone. It reads 11 running and 11 ended matches, or with `latest`
  the 11 newest, and a candidate is a match no other match called, since a cluster hands a called
  instance its caller's business id: a business key selects an order, not the instances it called.
  It asks for the caller of each called match that is not among them, by its id, a level of calls a
  read, at most 10, and a caller that matches too takes the match's place: it may lie past the
  matches handed over, or be exported after the instance it called. A candidate whose caller the
  cluster does not know makes the answer `callerUnknown`, since the order may still be to come; it
  is selected all the same. Where that leaves one candidate, or with `latest` none among the matches
  read, it reads the 1,000 newest in one search, whatever their state, so that an instance ending
  meanwhile is in it, and judges anew. None or several candidates are an answer, not an error, at
  most 10 of them named, running before ended and the newest first, with `unsettled` where the
  cluster holds more than the 1,000 and one candidate is all it found, or another match called each
  of the newest; each surface words the refusal. Without a filter it selects none and sends nothing.
  `ClusterInspection.of` builds the view of an `InstanceDetail` in the keys of Camunda 7's: pure,
  `truncated` naming each cut and `unread` the keys Camunda 7 fills that the rows shown leave `null`
  or out (`UnreadKeys`: a timer's due date only where a timer waits without one, a step's incidents
  only beside a path; where neither a subscription nor the diagram told what an element waits for,
  all it may wait for). At an event-based gateway that waits for a message too, the message alone is
  shown and spoken for. A key whose absence is the answer, such as the copies of an incident in
  calling instances, which a cluster does not make, is none of them. An incident shows its message's
  first line, its root cause where that says more than the line read flat, and where asked its whole
  text where it holds more than that line. A surface hands in what differs: the limits of the waits,
  incidents, variables and steps (`most`; the called instances have none), the cut of a message
  (`cutMessage`), the form of a whole text (`stacktrace`) and how a value's JSON is read and cut
  (`ClusterValueOptions`, since a family core parses no number past 2^53 itself). `ClusterValues.of`
  reads one variable alone by the same rule, for the server's variables tool.
- **One instance watched (`src/waiting`).** `InstanceWatch` is what the CLI's `pulse wait` repeats
  on a cluster ([#963](https://github.com/Miragon/pulse/issues/963)): `look()` reads the instance
  anew and says what it found (a condition asked for holds, an incident, its end, or that it is
  pending) and whether that is `settled`. The caller owns the rhythm, the deadline and the words;
  the watch owns what the lag of the export can fake. A cluster answers from secondary storage,
  seconds behind its engine, so an id it does not know may be one just started, an open incident one
  just resolved, and an instance that ended before the activity one whose last steps are still to
  come. A match whose caller it does not know may be an instance that the order started. Such an
  outcome settles once it was shown for 10 s without a break (`InstanceWatch.LAG_MS`; the longest
  lag measured was 7 s, on Elasticsearch with its defaults); at the caller's deadline the last look
  counts as it is, but for the end asked for, which is unsettled only where the caller is unknown:
  the CLI takes that for a timeout. An end, and an activity the instance or one it called entered,
  settle at once, the activity despite an open incident: neither is undone. There is no condition
  for an instance that rests: its jobs wait for workers, and no answer tells a job no worker took
  from one whose completion is not exported yet. A watch by filters selects (`InstanceSelection`)
  until the instance is sure, then keeps the id. `getReachedElements` of the runtime tells which of
  the activities asked for were entered by the instance or those it called, 1,000 instances at most,
  a search of one row each; once the instance was shown for 10 s, an activity that none of their
  diagrams and those of the processes they call holds is named as unknown. The watch cannot tell,
  and stays pending, where a call names its process at run time or binds it to the deployment, where
  a called process is not deployed or a diagram cannot be read, past 10 processes and where the tree
  was cut.

## Rules

- A family core: its src imports its own modules and engine-core's main entry alone, no other
  workspace package, no npm package and no Node built-in (`family-core-is-a-leaf`,
  `engine-core-consumers` in the repository's `.dependency-cruiser.cjs`); it builds to `dist` with
  no DOM and no Node types.
- The house rules of Pulse for VS Code, as for engine-core: classes, no comments, complexity 10,
  300 lines per file (`eslint.config.mjs`).
- `test/` holds the runtime, the kind of every failure, every reader, mapping and view to a fake of
  the transport port (`test/support/fake-transport.ts`, which answers by route, as a cluster
  would), the status and its scan to the kit's fake world and to rows of their own
  (`test/status`), an instance's selection and inspection to searches and details of their own
  (`test/selection`, `test/inspection`), its watch to a cluster that changes between two looks
  (`test/waiting`), and the seeds of the world, of its tenants and of the job world to a fake of
  their port (`test/testing/seed-world.test.ts`, `test/testing/seed-tenants.test.ts`,
  `test/testing/seed-jobs.test.ts`, `test/testing/seed-retries.test.ts`,
  `test/testing/seed-calls.test.ts`), and the commands to a fake that writes too (`test/writing`); the
  adapter's `test/rest/camunda-http.test.ts` holds its wire to the same port and the copied
  reasons and troubles equal to the transport's.
- Its rules are mutation-tested every night in the repository (StrykerJS over `src/mapping`,
  `src/reading/instance-filters.ts`, `src/reading/version-floor.ts` and `src/c8-failures.ts` against
  the package's own tests; owner decision 2026-11-17): how the cluster's answers map onto the
  contract's read models (the incident filters, the open jobs' filter and a job row among them, a
  task's filter and row, and the task search's pages and count in `src/reading/task-search.ts`),
  the contract's instance filters as the cluster's, the
  version floor and the kind of every failure, which the C8 adapter and the MCP server both run, so
  a surviving mutant is a wrong answer on every surface. `src/status` joined them with a cluster's
  status (#841, J1), whose judgement the server's status, verdict and cockpit count by, and
  `src/writing` with the writes (#842): a write's failure, the retry of an incident's job, the
  change of a variable and the cancel of an instance, then `src/selection` and `src/inspection`
  with an instance's inspection (#963), which decide the instance a business key selects, and
  `src/waiting` with its watch (#963), which decides the exit code a script acts on. The REST
  client, the other readers and `src/testing` (the recorded board, the world and its seeds) are not
  mutated.

```sh
pnpm --filter @miragon/pulse-c8-core test   # the runtime, its failures, the readers, the mappings and the views, coverage floors
pnpm --filter @miragon/pulse-c8-core build  # dist, which the C8 adapter's tests and bundles read
pnpm --fail-if-no-match --filter @miragon/pulse-c8-core exec stryker run  # the mutation run (--mutate <file> narrows it)
```

## Testing helpers

`@miragon/pulse-c8-core/testing` exports the conformance world of `@miragon/pulse-engine-core/testing`
as a Camunda 8 cluster holds it, and a board and the shared screens recorded from it.

`C8WorldSeed.seed(engine, plan)` seeds that world into a cluster over a port the caller hands in
(`C8SeedEngine`: the REST root, a `fetch`-shaped `send` that signs its requests in, the `wait`
between two polls and the clock, `now`), so it needs no `fetch`, no file, no timer and no login of
its own: it deploys the world's diagrams (`label@1`, `order@1`, `order@2` marked as a second
version, `dispatch@1`), starts its instances with their business ids and variables, fails every
job of `charge-payment` and `render-label` without retries once the secondary storage shows each
one's row with its element, since 8.9's exporter for Elasticsearch and OpenSearch writes a job
created and failed within one of its batches without it (each deployment, start and job
activation names the default tenant `<default>`, which a cluster with multi-tenancy requires and
one without takes alike), sets the local variable on its element
instance and waits until the secondary storage shows the world (the active instances per process
and the open incidents of the kit's fake world, to which this package's test holds the seed, and
the local variable), at most two minutes per step by the port's clock. It answers the cluster's
keys by alias as strings, which the caller brands into engine-core's `SeededWorld`. The plan is
engine-core's `WORLD_DEPLOYMENTS`, `WORLD_INSTANCES` and `WORLD_LOCAL_VARIABLE` with the text of
each diagram: the Zeebe diagrams of the world, with the kit's element ids, live in `world/` beside
`src/` (not in the tarball), and each suite reads them from the repository. `world/waits.bpmn`,
a process that waits for a message, a timer and a signal, is no part of the world: the C8
adapter's suite deploys it for its wait states, and its `c8:up` reads every diagram there. Nor is
`world/job-worker-task.bpmn` (`pulse-refund`), which waits at a Camunda user task and at two
job-worker user tasks, one assigned to `demo` with a due date: the adapter's suite and `c8:up`
deploy it for the job-worker tasks. Three
suites seed it: the C8 adapter's conformance suite
(`packages/connectors/c8/c8-adapter/test/c8-conformance.engine.test.ts`), the MCP server's
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/c8-runtime.engine.test.ts`),
both on a cluster in Testcontainers (in CI too, `Engines (Camunda 8)`), and this package's own
test over a fake port (`test/testing/seed-world.test.ts`), which also holds the diagrams to the
job types and elements the seed relies on.

`C8TenantSeed` brings a cluster with multi-tenancy (`camunda.security.multiTenancy.checksEnabled`,
which a cluster refuses on an unprotected API) to the kit's tenant world over the same port:
`open(engine, tenancy)` creates each tenant (`POST /tenants`) and assigns each member, a user or a
client, to it and to `<default>` (`PUT /tenants/{tenant}/users/{username}` or
`/clients/{clientId}`), before the world is seeded, since a login reads only its tenants' data;
`seed(engine, plan)` deploys engine-core's `WORLD_TENANT_DEPLOYMENTS` into their tenants, a second
version of a tenant marked by its alias, waits until the secondary storage shows each version by
its key, and answers the keys by alias; where the plan names instances
(`WORLD_TENANT_INSTANCES`), it starts each in its version's tenant, fails each one's job and waits
until the secondary storage shows each open incident, and where it names instances that wait at a
user task (`WORLD_TENANT_WAITING`), it starts each after them and waits until the secondary storage
shows each and its open task (searched by its key alone, the exact match 8.9 takes), answering the
instances' keys too. The C8
adapter's suite and the MCP server's Camunda 8 wire run both on their legs with tenants
(`PULSE_C8_TENANCY=multi`), the tenant world after every other check, and this package's test
holds them to a fake port (`test/testing/seed-tenants.test.ts`).

`C8JobSeed.seed(engine, plan)` brings a cluster to the kit's job world over the same port: it
deploys `world/invoice.bpmn` (`pulse-invoice`, whose one task is a job of `send-invoice`), starts an
instance per outcome of engine-core's `WORLD_JOB_INSTANCES` in `<default>`, activates their jobs,
waits as the world's seed does until each one's row shows its element, fails one with the plan's
retries left (`WORLD_JOB.retriesLeft`) and a back-off of an hour, completes one, and fails one
without retries before it cancels its instance; then it waits until the secondary storage shows each
job `FAILED` with its retries, `COMPLETED` and `CANCELED`, and the version, and answers the
version's key and the instances' keys. The C8 adapter's suite and the MCP server's Camunda 8 wire
seed it after the read laws, before the tenant world, and this package's test
holds it to a fake port (`test/testing/seed-jobs.test.ts`).

`C8RetrySeed.seed(engine, plan)` brings a cluster to the command world's retry part over the same
port (engine-core's `WORLD_RETRY_INSTANCES`: `CMD-RETRY`, `CMD-TWICE`, `CMD-KEEP`): it starts each
on the version the plan names (the seeded world's `order@2`) in `<default>`, activates their jobs of
`charge-payment`, fails each without retries once its row shows its element, waits until the
secondary storage shows an open incident of each, and answers the instances' keys. The C8 adapter's
suite seeds it after every other check, since a write changes the world the reads count, and this
package's test holds it to a fake port (`test/testing/seed-retries.test.ts`).
`C8VariableSeed.seed(engine, plan)` starts the variable part alike (`WORLD_VARIABLE_INSTANCES`:
`CMD-EDIT`, which waits at its review, and `CMD-ENDED`, which ends at once) and waits until the
secondary storage shows every variable of each and the search shows each as it waits or ended,
since on Elasticsearch the instances can show later than their variables
(`test/testing/seed-variables.test.ts`).
`C8CancelSeed.seed(engine, plan)` starts the cancel world (`WORLD_CANCEL_INSTANCES`: `CMD-CANCEL`
failed at its charge as the retry part is, `CMD-CALLER` and `CMD-CHAIN` on `dispatch@1`, `CMD-DONE`
ended at once) and waits until the search shows each as it waits or ended and each caller's called
instance (`test/testing/seed-cancels.test.ts`).

`C8_BOARD_ENGINE` is a board and a model: the text of a board file over one cluster with every
widget and a refused one (its diagram over the process that calls another, so its badge counts the
incident in the called instance), that cluster's answers to the board's reads under `/v2`
(`C8RecordedAnswer`: method, decoded path, query and JSON body, and the JSON answered, or for the
diagram's XML the text with its content type), recorded once from the world `C8WorldSeed` seeds on
`camunda/camunda:8.10.9` with H2 and no security, and the board they give in the JSON form of
`@miragon/pulse-board` (`BoardData`). It ships here because this package makes the requests: each
surface serves the answers to its own wire on the transport's recorded engine
(`startRecordedEngine` of `@miragon/pulse-http/testing/loopback`) and must build exactly that board,
so a board shows the same numbers on every surface without a cluster; the C8 adapter does
(`packages/connectors/c8/c8-adapter/test/c8-board-numbers.test.ts`), which also holds the board's
numbers to those of the kit's fake world, as the recorded Camunda 7 board's are, and so does the
MCP server's board feed over its own Camunda 8 wire
(`packages/connectors/engine/engine-connector/src/data/board-data.numbers.test.ts`), which leaves
each answer out in turn too, so the board shows that read's failure in its place and never a 0.
Both conformance suites hold a live cluster's board to the recording's numbers, so a cluster that
answers otherwise shows there. A request the runtime changes misses its answer and is named. No
script of the repository records the answers, so they are recorded by hand, as they were the
first time: start that cluster with the C8 adapter's `startCluster`
(`packages/connectors/c8/c8-adapter/test/support/engine-container.ts`, under
`PULSE_ENGINE_IMAGE=camunda/camunda:8.10.9`, `PULSE_C8_STORAGE=h2` and `PULSE_C8_SECURITY=none`),
seed the world with `C8WorldSeed` (as the adapter's `seedWorld` in
`packages/connectors/c8/c8-adapter/test/support/seed-world.ts` does), let the C8 adapter build the
board twice through a proxy in front of the cluster that keeps each request (method, decoded path,
query and JSON body) with the JSON the cluster answers, or its text and content type for an answer
that is no JSON, check that both builds give the same board and that a build over the kept answers
on `startRecordedEngine` gives it too with no request unanswered, and write the board file, the
answers and that board into `packages/connectors/c8/c8-core/src/testing/board-engine.json`.

`C8_SCREEN_ENGINE` is the same for the screens Pulse's surfaces share (`@miragon/pulse-screens`):
one cluster's answers to the screens' reads under `/v2`, the time a surface builds them at (`asOf`)
and the screens they give in their JSON form: the engine screen (`expected.engine`,
`EngineScreenData`); the instance screens (`InstanceScreenData`) of DSP-3001, which waits at its
call activity for the incident of the instance it called (`expected.instance`), and of that called
instance (`expected.calledInstance`); the process screens (`ProcessScreenData`) of pulse-order at
its latest version (`expected.process`) and at its version 1 (`expected.olderVersion`) and of
pulse-dispatch (`expected.callingProcess`); and the first page of every instance of pulse-order's
version 1 with the counts of each scope (`expected.instanceList`, `InstanceListData`); and what
the finder finds by ORD-1003 and by the key of the instance DSP-3001 called (`expected.find`,
`expected.findById`, `FindScreenData`); the editors' C8 adapter and the MCP server's Camunda 8 wire
build each exactly, with the figures of the recorded
Camunda 7 screens. Its answers come from one run of their own, first recorded by hand on
2026-11-20 as the board's; since #941 a script records them, after `pnpm build`, with Docker, from
the repository's root:

```sh
pnpm record:c8-screens
```

Its first half, the engine connector's `record:c8-screens`
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/c8-screen-engine.record.test.ts`),
starts `camunda/camunda:8.10.9` with H2 and no security, seeds the world with `C8WorldSeed`, waits
until every screen holds the kit world's figures, puts a proxy in front of the cluster that keeps
each request with what the cluster answers, reads every screen over the MCP server's Camunda 8
wire with the clock held at the second after the wait, fails on an answer the recorded engine
could not replay, and writes the answers, sorted as the status recording's are, with the screens
into `packages/connectors/c8/c8-core/src/testing/screen-engine.json`; then the script builds this
package and checks that the C8 adapter builds the screens and the finder's hits over those answers
exactly. A run anew asks the same requests and, on a fresh cluster, gives the same keys and
screens but for the instants.
So every key the answers name is that cluster's, and a screen built over them later reads the same
instances and versions; one that reads more is recorded again with the others in one run, never
joined from another recording.

`C8_STATUS_ENGINE` is the same for a cluster's status and the chat's cockpit on it (#767): one
cluster's answers to the reads of the CLI's `pulse status`, the MCP server's `engine_status`, its
verdict feed and the chat overview's health under `/v2`, the time they read at (`asOf`), the
processes a status by key names (`byKey`) and what each gives (`expected`: the status of the whole
cluster and of `byKey` as the CLI's `pulse status` prints it, `cliStatus` and `cliStatusByKey`,
#841 L4, and as the MCP server's `engine_status` gives it, the verdict, the health, what the three
judge at the two thresholds on the world's edge, and, for pulse-order and pulse-dispatch, the MCP
server's `engine_process_stats` over the last 14 days by day in UTC beside the web app's process
screen, #767 B4). The CLI's wire prints its two exactly
(`apps/cli/src/cli/status-world-c8.numbers.test.ts`), `test/testing/status-engine.test.ts` holds
them to the server's status but each incident group's message, which the server flattens and cuts,
and the MCP server's own Camunda 8 wire gives the rest exactly
(`packages/connectors/engine/engine-connector/src/tools/engine-status-c8.numbers.test.ts`,
for the verdict
`packages/connectors/engine/engine-connector/src/data/screens/verdict-data-c8.numbers.test.ts`, for
the health `packages/connectors/engine/engine-connector/src/data/contract/cluster-overview.numbers.test.ts`,
for a process's numbers `packages/connectors/engine/engine-connector/src/tools/process-stats.numbers.test.ts`)
and its Camunda 8 suite holds a live cluster to its figures, as the CLI's cluster suite holds
`pulse status` of one to `cliStatus` and `cliStatusByKey`, but for what a run gives anew (its
url, version and latency, each group's times and keys;
`apps/cli/test/integration/camunda8.it.test.ts`). Its answers hold the reads of the
cockpit's overview, incidents, process, instance lists, causes and jobs beside the model's and the
web app's reads of the same numbers too, each process's counts per element with their jobs without
retries and open user tasks, the instance screen of each instance it runs and the process screen
of each of its versions among them
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/c8-cockpit-reads.test-support.ts`),
and the model's task lists beside the process and instance screens of the same tasks (#841 U6),
which the routes' and the lists' numbers tests hold equal over them (D2), without an expected form
of their own. A script records it: `pnpm record:c8-status` runs `record:c8-status` of the engine
module, which starts
`camunda/camunda:8.10.9` with H2 and no security, seeds the world with `C8WorldSeed`, waits until
the cluster exported its two incidents, pulse-order's starts and end and its two open user tasks,
and reads each surface, `pulse status`'s reads among them, through a proxy that keeps every
request with its answer
(`packages/connectors/engine/engine-connector/src/lib/core-adapter/c8-status.record.test.ts`), then
the CLI's half, which writes what `pulse status` prints over those answers.

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
