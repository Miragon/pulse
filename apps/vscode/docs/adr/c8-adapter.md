# Camunda 8 adapter

- Status: accepted
- Last reviewed: 2026-11-15 (the wire on `@miragon/pulse-http` and its OAuth client, the REST
  client with checked views, the wording of its failures, the version floor and the reads onto
  the contract's read models; the runtime that answers the contract, the plug `C8Adapter` with
  its links into Operate and one token source per cluster and client; the package
  `@miragon/pulse-c8-adapter` in the c8 family, which both editor hosts compose for their
  `camunda8` profiles; the conformance kit on a local cluster, which no CI job starts until #531;
  the client secret masked in the cluster's texts, the Operate of a SaaS cluster; the hint for a
  token the cluster refuses and the wait of the token endpoint's hold; the hint for a 401 to a
  connection without a login; incidents newest first and full pages by the read laws, but for an
  incident whose version is gone; 2026-11-17: the REST client, the version floor, the readers and
  the mappings in `@miragon/pulse-c8-core`, behind a transport port the adapter's wire implements;
  later that day the runtime `C8Runtime` and the kind of each failure, `C8Failures`, in c8-core,
  the adapter a plug of its wire, its words and its BPMN dialect; 2026-11-29: the conformance
  kit in CI, `Engines (Camunda 8)`, since the owner settled #531's licence question; 2026-11-30:
  a container's row past the cap of its incident search says it stays undivided; 2026-12-01:
  incidents by element and type, their count and one by its key; 2026-12-06: a cluster's jobs
  searched and counted, those without retries apart, ahead of the contract; 2026-12-08: the
  adapter answers the retry port where its target's profile writes, which reverses the decision of
  2026-11-05 that it writes nothing; 2026-12-09: it answers the variable port beside it, and later
  that day the cancel of one root instance too, which the runtime view's connection leaves out;
  2026-12-12: a person's sign-in reads as its own, its end a call to sign in again and the
  cluster's 401 to its token with a hint of its own; later that day the suite signs a person in on
  the OIDC stack, whose client ID claim is `client_id`)

## Context

Issue #531 asks for read-only Camunda 8 support on SaaS and Self-Managed, which Thomas Heinrichs
built in #543 inside the extension. Camunda 8 is another engine with another API, the
Orchestration Cluster REST API (`/v2`), so it gets an adapter of its own, a dialect family `c8`
next to the c7 family's ([c7-adapter.md](c7-adapter.md)), behind the same engine contract
([runtime-contract.md](runtime-contract.md)). The two adapters share no code: what they share
lives in `@miragon/pulse-engine-core` (the contract), the runtime view (the ports) and
`@miragon/pulse-http` (the wire).

#543 came with its own HTTP seam (`camunda-http.ts`, a capped reader) and its own client
credentials grant (`auth/`, 424 lines). Since then the transport took both on: the deadline to
the last byte, no redirect, the 64 MiB cap, one retry after a 401 and the masking are
`@miragon/pulse-http`'s, and the client credentials grant with its single flight, early renewal,
holds and `Retry-After` is `clientCredentialsTokens` of `@miragon/pulse-http/oauth`. The adapter
re-lands on both and keeps what is its own: the cluster's REST calls, its views, its failures'
words, the version floor and the reads.

The reads rest on the answers of #543's spike on real engines, 8.9.27 and 8.10.8, each on H2 and
on Elasticsearch, each without security, with basic authentication and with OIDC:

| Question                                                                      | Answer                                                                                                                  |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Are `active` and `incidents` of the element statistics disjoint?              | Yes                                                                                                                     |
| Does a child's incident flag the parent, and does the call activity count it? | Yes: `hasIncident` on the parent, the call activity reads `active 0, incidents 1`, without an `incidentKey`             |
| Does an embedded sub-process count the incident of an element inside it?      | Yes, like a call activity: `active 0, incidents 1` on the sub-process, `hasIncident` without an `incidentKey`           |
| Do `variables` filters match element-scope variables?                         | Yes, on both storages                                                                                                   |
| What does `$gt` on a variable value do?                                       | It answers 400 ("cannot be parsed"), and so does `$lt`                                                                  |
| What does a client without read permission get?                               | `topology` 200, searches 200 with empty lists, single GETs 403                                                          |
| Do statistics list idle processes?                                            | No. They work on H2. `isLatestVersion` sorts only by process id and tenant                                              |
| Does the element search return a `PROCESS` row? Does a 1,000-key `$in` work?  | No row. Yes. A non-numeric key is a 400. Start times tie within a millisecond, so sort by key                           |
| Where does a count stop?                                                      | `totalItems` stops at 10,000 with `hasMoreTotalItems: true` on Elasticsearch; statistics stay exact                     |
| What do two tenants with the same process look like?                          | Statistics and searches span every tenant the login may read. Each tenant has its own versions, so `v1` can exist twice |
| Does a definition's XML arrive with its instances?                            | Not always: on Elasticsearch an instance's elements can be readable before its definition's XML is                      |

Two answers came later, on 8.9.28 and 8.10.9 with H2 and on 8.10.9 with Elasticsearch, without
security (2026-11-30, for #767). A version deleted while its instances run stays `DRAINING`: its
key still answers, its open incidents stay open, and where it was the latest it keeps
`isLatestVersion`. Its incidents resolve with its last instance, after which it is `DELETED`, its
key still answering and `isLatestVersion` still on it, though an older version runs on; only the
deletion of its history makes its key unknown. `deleteHistory` sent with the first deletion is
accepted while the instances run, and the key answers 404 once the version drained,
`isLatestVersion` then on the older version (8.10.9 with H2); only a second deletion while the
version drains is refused with a 409. So no open incident belongs to a version the cluster no
longer answers. On Elasticsearch a search refuses an offset whose page ends past 10,000 rows
(`from` 9,999 with `limit` 2 answers a 500), while the statistics answered every offset tried,
over a few rows.

## Decision

`packages/connectors/c8/c8-adapter` (`@miragon/pulse-c8-adapter`, private, bundled by the editor
hosts) is the c8 family's adapter of the runtime view, a plug: it holds the wire, the wording of
failures, its BPMN dialect and the plug of the ports. The runtime that answers the contract with
the kind of each failure, the REST client, the version floor and the readers with their mappings
onto the contract's read models are the family's core, `@miragon/pulse-c8-core`
(`packages/connectors/c8/c8-core`, published, built to `dist`), which the adapter runs over a
transport port its wire implements, so that another surface runs the same reads over a wire and
words of its own, as the MCP server's engine module does. `C8Adapter`, the package's one export,
holds one `CamundaTransports`, which builds the transport of a connection and holds the one
`ClientCredentialsSources` of the adapter. The composition root of each editor host builds the
adapter once per process.

- **No client library, no CLI.** `@camunda8/orchestration-cluster-api` brings 1.5 MB of
  JavaScript and zod, which the closed world forbids, reads its settings from the environment,
  which breaks "the engine shown is the engine queried", and retries on its own. `c8ctl` would mean
  a process per call. The REST client and its views are written by hand: no client is generated
  from the cluster's spec, which is under the Camunda License 1.0.
- **The wire (`src/wire`).** `CamundaWire` builds one `Http` of the transport per connection: the
  connection's URL, its deadline to the last byte (the profile's `timeout`, else 60 s; a token
  request's at most 30 s), 64 MiB and a read-only connection, which refuses a
  request its caller does not mark as a read before sending it. The REST client marks each of its
  requests, each `POST …/search` included, as a read. The credential is the transport's: none,
  Basic as UTF-8, or a bearer credential over the token source of the connection's client
  credentials or the renewing tokens of a person's sign-in. A URL or credentials the transport cannot use (a user name with a colon) fail each
  call as `misconfigured`, sending nothing. The wire turns every failure into an adapter-local
  reason, data that names no type of the transport: `HttpFailure` by its reason (`HttpReasons`, the
  hints to the host name, the certificate, the network path and the REST root after a redirect),
  an error answer by its status, the problem's text cut to one line and its `title`
  (`AnswerReasons`), and `TokenFailure` by its kind, status, code and hold (`TokenReasons`, the
  endpoint without its query). A `POST` search reads JSON losslessly (`WireJson`): an integer
  beyond 2^53 keeps its digits, so a view refuses it as no number instead of rounding it.
- **Token sources (`ClientCredentialsSources`).** The idea of #543's `TokenSources`, on the
  transport: one source per cluster and client (the connection's URL, the token endpoint and the
  client ID), in memory. The editor hosts build their connections anew on every reload, so a
  connection built anew with the same secret, audience and scopes (in any order) takes the source
  that is there and keeps its token and its hold: a wrong secret costs one token request a minute,
  not one per read. A changed secret, audience, scopes or token deadline (the profile's `timeout`,
  at most 30 s) replaces the source of that cluster's client and asks at once, so a corrected
  secret leaves no source behind that keeps the old one in memory, and two clusters that share a
  client keep a token each. The client authenticates with `client_secret_post`, as the Camunda
  login services expect, and the form names an audience and scopes only when the connection does.
  A cluster that quotes the client secret back in an error text (a stack trace) gets it masked
  like the issued token, in its message and title and in a token endpoint's error code
  (`SecretMask`), though the secret goes to the token endpoint alone (owner's delegate,
  2026-11-15).
- **A person's sign-in.** A host that signs a person in hands the connection renewing tokens
  (`signedIn`), which the wire sends as a bearer token, renewed once after a 401, as any wire
  takes them. Its reasons carry who sent the token (`TokenReason.sender`): a token failure that
  ends a sign-in (a refused client, grant or scope, a token expired) reads "Your sign-in to this
  cluster ended" or "expired" with "Sign in again with Set credentials." alone, and reaches c8-core
  as an expired token, which it takes as `unauthorized`, so the panel offers Set credentials. No
  text of a sign-in names the token endpoint's hold, which only a client's token source keeps. A
  cluster's 401 to the token names the issuer and audience to check and that Pulse signs in to
  Camunda 8 SaaS with client credentials only. Its 403 keeps the cluster's words and c8-core's
  hints (secondary storage, a write's permission): whether a cluster takes the token as the person's
  or as the client of the sign-in depends on its claim settings, which Pulse cannot see.
- **The transport port (c8-core's `src/port`).** The REST client sends through
  `CamundaTransport`, which the adapter's `CamundaHttp` implements over the wire: `get` and `post`
  resolve the JSON of an answer, read losslessly, `text` its text, every request a read, and
  `failure(error)` copies a failure's fields and no words (`CamundaFailure`: an answer's status,
  title and what it states and whether it redirects; the transport's reason and code for a
  request that got no answer or was never sent; a token failure's trouble, status, code, problem,
  hold and cap, never the token endpoint). The reasons and troubles are structural copies of the
  transport's, which the adapter's tests hold equal, so c8-core imports no transport.
- **The REST client (c8-core's `src/rest`).** `RestCamundaClient` has one method per call of `/v2`
  the reads need; `CamundaViews` turns each answer into a checked view, field by field, so an answer of
  another shape fails as `unexpectedResponse`. A walk reads 500 rows a request, a search by its
  cursor and a statistics read by offset, up to 10,000 rows, and a search over keys asks for at
  most 1,000 at a time; a search for an instance's jobs by such keys reads pages one row larger
  than its keys, so 1,001 at most, and a search by its cursor ends on a short page, never on a
  count. An instance's rows say when they cut (its detail's `truncated`), and a capped running
  count, which the statistics make exact, stays a lower bound where they hold more; the
  definitions, their versions, the versions a call names and the statistics, whose lists in the
  contract carry no cut, fail past 10,000 rows as `unexpectedResponse` in c8-core's
  words (`PastTheCapError`), never a list that stops there. On a medium cluster each of them is
  one request, a walk at most 20. A lookup by key reads a 404 with the title `NOT_FOUND` as none
  (an 8.10 endpoint on 8.9 answers `Not Found`, which fails), and a key the transport refuses
  before sending (`.`, `..`) as none too, both read from the port's fields. `CamundaRequestError`
  is built from the wire's reasons and carries those fields; only the wire imports the transport.
- **Failures (c8-core's `C8Failures`, the adapter's `src/errors`).** c8-core alone decides which
  of the contract's failures a `CamundaFailure` is (`C8Failures.kindOf`): 401 `unauthorized`, 403
  `forbidden`, a redirect and a 404 `misconfigured`, any other status `engineFailure`, no answer
  `unreachable`, an answer above the cap `unexpectedResponse`, a request the transport refuses or a
  login it cannot send `misconfigured`, and a token failure by its trouble. It says in its own words
  what holds on every surface, the surface's hint first: a 404 that names no missing resource gets
  the hint that the profile's url must be the cluster's REST root and end in `/v2`, and a 403 that
  names missing secondary storage says that the cluster has nothing to read. The adapter words the
  rest (`ErrorTranslation.wordsOf`, the runtime's `wordsOf`): the wire's message and hint, or
  `TokenTexts`, which words a token failure with its way out (031dc1f4 of #543): a refused client
  by its code, a refused audience or scope with the profile's settings to check, a 403 with what
  the client may get a token for, a
  redirect or another status with the `tokenEndpoint` to check, and a token answer above the cap
  with the cap the transport's OAuth client applied, which the wire takes from that failure alone
  (`packages/connectors/c8/c8-adapter/test/wire/token-reasons.test.ts`: a timeout's deadline is no
  cap); it never shows the secret, the description or the body. A way out and a rate limit say
  when Pulse asks the token endpoint again, the hold after its last answer (a minute after a
  refusal, a rate limit's `Retry-After`; an uneven hold above two minutes as "about" whole
  minutes). The wire gives a cluster's 401 to a client's token the
  hint to check the client's rights and the audience and to enter a changed client ID or secret
  with Set credentials (owner's delegate, 2026-11-15); a 401 to no login says the status alone,
  without the cluster's internal detail, and to add a login with Set credentials, as on every
  surface; a 401 to Basic keeps the cluster's words alone.
- **Version floor (c8-core's `src/reading/version-floor.ts`).** The cluster's `gatewayVersion` is read once
  per client; below 8.9 a read fails as `misconfigured` with the version it found, in the
  surface's words (`wordsOf`, which the server ends with the engine's name). 8.8 has no
  `businessId` and no statistics endpoints. A version that does not parse is left to the cluster,
  and a failed read is tried again.
- **The reads (c8-core's `src/reading`, `src/mapping`).** One reader per question of the contract, each a
  class over the REST client, and the mappings from the checked views onto engine-core's read
  models (#543, with bba04dea and 557a4ce7). What the laws forced:
  - A key is a decimal Java long: an optional minus and 1 to 19 digits within its range, since the
    cluster answers 400 beyond it. Anything else is unknown and costs no call (`Keys`), which "Go
    to instance" and the id laws rely on.
  - The definitions are the newest latest version of each process across tenants, an idle one
    with zero counts, and the statistics' counts summed over tenants; where the cluster marks only
    a deleted version the latest, one search of the versions of such processes (`$in`, at most
    1,000 ids a search) names the newest version left in each one's tenant, and a process with
    none left is left out (`KeptVersions`, which a call bound to the latest version follows too).
    The versions come newest first with their row of the statistics by version, a deleted one
    left out and a draining one listed.
  - Running is `endDate: { $exists: false }`, the order `startDate` descending, then
    `processInstanceKey`. A page cursor carries the rows seen and the cluster's cursor, and a
    search goes on past a capped total. A count comes from the search; a capped one falls back to
    the exact statistics for a plain running count of the engine, a process or a version, and is
    `{ count: 10000, atLeast: true }` otherwise, a count in a time window too. A time window is a
    range of `$gte` and `$lt` over `startDate` or `endDate` (an end range in place of
    `$exists`), and over `creationTime` for incidents; a running filter with an end window finds
    nothing without a request (2026-12-01, #767).
  - A variable's `equals` is `$eq`, its `notEquals` `$notIn` with one value: on H2 `$neq` with a
    numeric value skips text values. `like` goes out as `$like` with the JSON quotes around the
    pattern and `?` and `\` escaped. Greater than, less than and a date fail as `unsupported`
    before anything is sent.
  - Incidents come newest first (`creationTime` descending, then `incidentKey`), filtered on the
    cluster and paged by its cursor, so a page holds its limit until the last. An incident
    names its version from one read per definition (`DefinitionRefsCache`, which reads a
    missing or failed one again), a draining version's as any other's: up to eight versions a
    page has not read by key, more by a search of their processes' versions, since the
    definition search takes no list of keys on 8.9 or 8.10 (2026-12-03). A row whose version the
    cluster no longer answers, which no open incident has, is left out and the page filled from
    the next pages by the cluster's cursor, each asking for the rows still missing. A page skips
    at most 100 such rows before it fails in words, however its windows shrink: each refill that
    leaves it short skips one at least, so a page costs at most 101 searches, and 100 rows are
    as many as the largest page a surface asks for (the server's tools page at most 100 rows, a
    board's list holds 50). So every page but the last holds its limit, and the definitions and
    versions count the open incidents the search lists. An element is the search's `elementId`, a
    type its `errorType`; a type that is no word of the cluster's kind (upper case, digits and
    underscores) finds and counts none without a request, since the cluster refuses a value outside
    its list of types with a 400 and reads a lower-case one as the upper-case word, while a word of
    that kind the cluster does not know (8.10's `SECRET_RESOLUTION_ERROR` on 8.9) it refuses as
    ever. `countIncidents` is the search's total without a row, a lower bound past 10,000, and
    counts a row the search leaves out for its missing version too. `getIncident` reads
    `GET /incidents/{key}`, which answers a resolved incident too, and answers one only while its
    `state` is `ACTIVE`, named as the search names it (2026-12-01, #767). Its
    details are its error message with the root cause by engine-core's `RootCauses`, the rule
    every dialect shares, instead of #543's copy of it.
  - A container's own incidents (a call activity, an embedded or event sub-process, an ad-hoc
    sub-process, a transaction) come from one `incidents` search per such element with an incident.
    The rest of its count belongs to the elements inside it and counts as active; on a call activity
    it is also `incidentsInCalledInstances`. When that search stops counting (above 10,000 on
    Elasticsearch), the row keeps the cluster's counts and says so, `undivided: true` of
    engine-core's `ElementStatistics`, and so does every row with an incident of a version whose
    diagram is missing or too long to read (4 Mi characters), where no container is known: a surface
    shows the sum as incidents together, never a false split (the engine-core README's rule). That
    reverses this entry's "engine-core gains no field for it" of 2026-11-15, by the owner's decision
    of 2026-11-30 (#767, Q7).
  - A cluster's jobs are the contract's `searchJobs` and `countJobs` of `C8Runtime`, ahead of it
    since #841's J2 and admitted by its J3, for every kind of job through `POST /jobs/search`. A job
    is open while its row has no `endTime` and is not `ERROR_THROWN`, and without retries where it
    is open at 0 retries or below (`retries $lte 0`), so a canceled instance's job, which keeps 0
    retries, and one failed with retries left are not among them. A filter names a process with its
    tenant, a version, an instance and an element or none (`elementId $exists: false`). On 8.9 with
    Elasticsearch or OpenSearch the exporter clears the element of a job it writes `FAILED`,
    `ERROR_THROWN` or `RETRIES_UPDATED` in the batch that created it, so there the count at an
    element is a lower bound wherever its version counts jobs without one, which the caller marks
    (decision 5 of #841); H2 and 8.10 keep the element, and so does 8.9 where the failure is
    exported after the creation, which the seeds of the read and job worlds wait for. The rows come
    fewest retries first, then by key, by the cluster's cursor, each named as an incident is; a row
    whose version the cluster does not answer, gone or not yet exported, or that names none, is left
    out and the page filled from the next pages. A count is the search's total, a lower bound past
    10,000.
  - A cluster's open user tasks are the contract's `searchOpenTasks` and `countOpenTasks` of
    `C8Runtime`, ahead of it since #841's U0 and admitted by its U1, through
    `POST /user-tasks/search` in the six open states an instance's waits ask for. A filter names a process with its tenant, a version, an
    instance and an element, each by the field 8.9 matches exactly. The rows come oldest first by
    the cluster's cursor, each named from its own row, so none is left out. The search lists no
    job-worker user task (a user task without `zeebe:userTask`), which runs as a job of the type
    `io.camunda.zeebe:userTask` and the kind `BPMN_ELEMENT`, so a count is the search's total plus
    those jobs open in the scope (one jobs count, #841's U2), a lower bound past 10,000 where
    either stops, and a page of a scope that holds such a task is a part (`part`). An instance
    waits at one as at a user task, its assignee and due date from its job's headers, by the job's
    key and creation (#841's U5). The adapter's engine suite proves on 8.9 and 8.10 that the jobs
    search lists the job, the user task search does not, and the instance names a `userTask` wait
    by that job (`world/job-worker-task.bpmn`).
    The tenant law of the tasks reads the tenant world's claim (`world/claim.bpmn`, a Camunda user
    task), which `C8TenantSeed` starts in `pulse-north` and waits for until its task is exported.
  - An instance's own variables are the contract's `getInstanceVariables` of `C8Runtime`, admitted
    by #841's M2: the variable search by the instance's key as the scope, so a variable local to an
    element is never among them, beside the instance's GET, which tells an unknown instance. A value
    past the preview the secondary storage keeps of any value (its own setting, 8,191 characters
    by default, 4,000 on Oracle) is listed as that preview, `truncated`; asked for by its name, the
    search asks for whole values (`truncateValues=false`), so it is never cut. The adapter's engine
    suite holds both with a string and an object twice that long, on 8.9 and 8.10.
  - `calledFromElementId` comes from `parentElementInstanceKey`, a called process from
    `zeebe:calledElement` by its binding (latest, or its version tag; a deployment binding names
    no definition, and a call whose process a FEEL expression decides is left out). The latest
    versions come from one definitions search over the ids the diagram's calls bound to the latest
    name (`processDefinitionId` `$in`, at most 1,000 ids a search, each id once), never from every
    latest version of the cluster (#691 F15), a deleted one never the latest (`KeptVersions`, as
    the definitions); a diagram without such a call sends none, since a cluster reads an empty
    `$in` as no condition at all (8.9.28 and 8.10.9 on H2). `BpmnText`
    reads the diagram as text, as the C7 family's reader does, but like an XML parser where it
    matters: self-closing elements, both quote styles, entities, and comments and CDATA removed
    until none is left, so a comment that a removal puts together hides nothing (557a4ce7). A
    diagram is read once and a missing one is none.
  - An instance is read first, because an ended read stops live updates. Its details follow,
    over the whole called tree with at most 50 instances, eight members at a time, and
    `truncated` says when it holds only part of it. The wait states come from the active elements
    and their open jobs of any kind, so a long history can't push them out; a job-worker user
    task's job is a user task's wait, any other job a worker's. A listener job of the
    process itself is a wait at the BPMN process id, a container waits only on an open job or an
    incident of its own, and a message subscription belongs to an element by key and element id,
    so a boundary event's message is not its host's wait (bba04dea). The path keeps the newest
    10,000 runs, and a cut sets `truncated`; a local variable of a run past the cut keeps its
    element through one `GET /element-instances/{key}`, looked up once per reader.
- **The runtime (c8-core's `C8Runtime`).** `C8Runtime.over(transport, { wordsOf })` answers each
  question of `ProcessRuntime` with its reader, after the version floor, and turns every failure
  into a `RuntimeError`: one of its own passes as it is, any other gets its kind from
  `C8Failures` and its message and hint from the surface's `wordsOf(error, kind)`, which, unlike
  the `failureOf` of c7-core's `C7Runtime`, decides no kind. `describeEngine` names the product
  `Camunda 8` and the cluster's
  `gatewayVersion`. A count is a lower bound (`atLeast`) where the cluster stops counting and no
  statistics give the exact number. `refusedVariableConditions()` names `ordering` and `date`,
  which fail as `unsupported` before anything is sent. An incident's details are its whole error
  message with its root cause, none for a key that cannot exist or a missing incident; an incident
  by its key is the open one the search lists, none once it is resolved. The runtime
  is read-only by absence (#543): `proposeMigration` and `checkMigration` do not exist, so the
  runtime view offers no migration, `getBulkOperation` answers `undefined` and `getBulkFailures`
  none, since no bulk operation starts.
- **The plug (`C8Adapter`).** `runtime(connection)` builds c8-core's `C8Runtime` over the
  connection's transport, which its `CamundaTransports` builds, and the adapter's words, so every
  runtime of the adapter shares its token sources. `commands(connection)` answers engine-core's
  `IncidentRetries`, `VariableChanges` and `InstanceCancellations`, c8-core's `C8Commands` over a
  wire that writes, and only where the
  connection says its target writes (`readOnly: false`, which the host kit sets from the profile,
  read-only for a cluster unless it says `"readOnly": false`); any other connection gets no port
  and stays read-only. Each write sends the `operationReference` the host kit hands it through
  `withOperationReference` (writes over the same transport, a `C8Commands` of their own, as the
  MCP server builds one per call), which its write line names; a write called without one, in the
  adapter's tests and the conformance suite, sends one the adapter mints from 53 random bits.
  The runtime view's connection leaves the cancel out, since its panels cancel in bulk, which a
  cluster does not take ([writes.md](writes.md)), so no panel calls it, only its tests.
  The runtime view offers the retry and a variable's edit under its `WritePolicy`, which takes a person's Basic login
  or sign-in before a write beyond this machine, so a cluster signed in with client credentials writes
  nothing there. `cli` answers `undefined`: no `pulse` command triggers a wait of a Camunda 8
  cluster, where the CLI reads only its ping and status. `webUi(webUiUrl)` gives
  `OperateWebUi`, the links into Operate, for a URL whose path ends in `/operate` (on SaaS
  `<region>.api.camunda.io/<cluster>/operate`; the legacy host `<region>.operate.camunda.io`,
  deprecated with 8.9, is due to go with 8.10): the overview its root, an instance
  `processes/<key>`, a version the process list filtered to that process and version
  (`processDefinitionId`, `processDefinitionVersion`), with the running instances and those with an
  incident, the routes and parameters of Operate 8.9 and 8.10 (read from their bundles). Any other
  URL gets no web UI, the cluster's root included.
- **Closed world.** `packages/connectors/c8/c8-adapter/.dependency-cruiser.cjs`
  (`pnpm lint:architecture:c8-adapter`): its own modules, the main entries of engine-core and
  c8-core, the runtime view's ports, and in `src/wire` alone the transport's main entry and
  `./oauth`
  (`http-only-in-the-wire`, `http-by-its-entries`); no Node built-in, no c7 package (the
  repository's `adapters-own-their-family`). The house rules of the editor trees hold here too,
  keyed on the role of the package (`packages/connectors/*/*-adapter` in `eslint.config.mjs`), and
  in c8-core, which keeps them as engine-core does. c8-core is a family core: engine-core's main
  entry is its one edge out (`family-core-is-a-leaf`), and only a dialect family's core implements
  the contract (`DIALECT_FAMILIES`, `engine-core-consumers`).
- **The C7 wire refuses client credentials.** `EngineCredentials` of the runtime view's ports gains
  `clientCredentials` (token endpoint, client ID, secret, audience, scopes). The C7 adapter's wire
  (`engine-wire.ts`) handles every kind by name and refuses this one as `misconfigured` before
  anything is sent; a credential of another kind no longer falls to none.

## Consequences

- The wire passes the transport's `TRANSPORT_CASES` it can express on their loopback engine
  (`packages/connectors/c8/c8-adapter/test/wire/transport-cases.test.ts`: Basic and a read-only
  connection, the deadline turned from the adapter's 60 s into the case's), each write through
  c8-core's `C8Writes` as the retry sends it, whose failure says whether it may have applied; it
  leaves out a fixed token, passthrough and a renewed one, since its tokens come from a token
  endpoint, a caller's abort and its fixed cap.
  `packages/connectors/c8/c8-adapter/test/wire/camunda-wire.test.ts` holds the read-only
  connection: a request marked as a write is refused, and nothing is sent.
- `packages/connectors/c8/c8-adapter/test/c8-commands.test.ts` holds the retry over the adapter's
  wire (the requests in order, one minted reference in both bodies, a refused grant named, a
  failure that may have applied said so once, whether c8-core or the wire decided it, and an
  incident the search still showed open that the cluster had resolved: only its job's retries
  set, no advice to retry again),
  `packages/connectors/c8/c8-adapter/test/c8-variable-changes.test.ts` the variable change (the
  instance's own scope, every digit and the minted reference, a 504 that may have applied) and
  `packages/connectors/c8/c8-adapter/test/c8-cancellations.test.ts` the cancel (a running root read
  first, then cancelled with the minted reference, a called instance refused, naming its root),
  each with a refused grant named, and the suite on a cluster runs engine-core's retry, variable
  and cancel laws with a writer grant (`UPDATE_PROCESS_INSTANCE` for the retry and the variable
  change, `CANCEL_PROCESS_INSTANCE` for the cancel, `cluster-settings.json`) on the command world's
  parts, seeded by c8-core's `C8RetrySeed`, `C8VariableSeed` and `C8CancelSeed` after every other
  check, the search read again until the export shows each write (`writeVisibility`), and refuses
  each write to a login that only reads as `forbidden`, naming the grant it lacks.
- `packages/connectors/c8/c8-adapter/test/wire/client-credentials.test.ts` holds the token reuse:
  a connection built anew sends no second token request and keeps a refusal's hold, another secret
  asks at once. `packages/connectors/c8/c8-adapter/test/c8-adapter-tokens.test.ts` holds it for
  the runtimes of one adapter: a reload keeps the token and the hold, a corrected secret, audience
  or scopes replaces the source of that cluster's client, and two clusters keep a token each.
- `packages/connectors/c8/c8-core/test/c8-runtime.test.ts` holds the runtime to the contract on
  the fake of the transport port (the floor before every question, the failures, the refused
  conditions, what it does not answer, one question per reader),
  `packages/connectors/c8/c8-core/test/c8-failures.test.ts` the kind of every status, transport
  reason and token trouble and the words c8-core adds,
  `packages/connectors/c8/c8-adapter/test/c8-plug.test.ts` the plug over the adapter's wire and
  words, and `packages/connectors/c8/c8-adapter/test/c8-web-ui.test.ts` the links into Operate.
- The reads are proven on a fake of the transport port
  (`packages/connectors/c8/c8-core/test/support/fake-transport.ts`): each reader in
  `packages/connectors/c8/c8-core/test/reading`, the instance detail by topic in
  `packages/connectors/c8/c8-core/test/reading/instance-detail`, the mappings in
  `packages/connectors/c8/c8-core/test/mapping`, the REST client and its views in
  `packages/connectors/c8/c8-core/test/rest`. `packages/connectors/c8/c8-adapter/test/rest/camunda-http.test.ts`
  holds the wire to the port: the headers it sends, the fields it copies for each failure, and the
  port's reasons and troubles equal to the transport's.
- The jobs reads are proven on the same fake: their filters and a row in
  `packages/connectors/c8/c8-core/test/mapping`, the order, the open states, the jobs without
  retries and the refilled pages in `packages/connectors/c8/c8-core/test/reading/job-search.test.ts`
  and `packages/connectors/c8/c8-core/test/reading/job-pages.test.ts`. On a cluster
  (`packages/connectors/c8/c8-adapter/test/support/job-search.ts`, in the conformance suite) a
  process of its own fails jobs out of retries, with retries left (1, with a one-hour back-off)
  and with retries -1, and one out of retries before its instance is canceled; it completes one,
  cancels one instance, throws one error and leaves two waiting at equal retries; its seed waits until the search names every open job by its version, which
  Elasticsearch exports apart from the job rows. It proves that the cluster applies every filter
  and the order: an element no job waits at counts none, the jobs at the element and those without
  one count as the rows name them (every job keeps its element on H2 and on 8.10), the two waiting
  jobs come by key, and a job failed with retries 1 and a back-off of an hour reads `FAILED` with
  `hasFailedWithRetriesLeft` and stays out of the jobs without retries.
- A container with more than 10,000 incidents of its own on Elasticsearch keeps the cluster's
  unsplit counts and is `undivided`, so no surface counts the incidents inside it as its own. The
  conformance world never reaches that many: its law holds every row of the world divided, and
  `packages/connectors/c8/c8-core/test/reading/element-statistics-reader.test.ts` sets the field on
  a capped fake exactly where the search stops, and on every row with an incident of a version
  whose diagram is missing or too long to read.
- The conformance kit proves the adapter on a local cluster in Testcontainers
  (`packages/connectors/c8/c8-adapter/test/c8-conformance.engine.test.ts`, `test:engines`): the read
  laws on the kit's world, deployed as Zeebe diagrams with the kit's element ids
  (`packages/connectors/c8/c8-core/world`) by c8-core's seed (`C8WorldSeed` of
  `@miragon/pulse-c8-core/testing`, which the MCP server's Camunda 8 suite seeds with too), the job
  laws on the kit's job world (`C8JobSeed`: a job failed with retries left and a back-off of an
  hour, a completed one, one failed without retries in an instance then canceled, whose row the
  cluster keeps `CANCELED` at 0 retries), seeded after the job search and before the user task
  search and the tenant world,
  both seeds failing a job only once its created row shows its element, the recorded board's numbers
  over that world, the wait states an instance names (message, timer, signal), and per login what it
  reads: nothing without credentials or with a wrong secret (`unauthorized`), empty lists without
  permissions, one token across rebuilt connections and parallel reads, one token request after a
  refused secret, a short-lived token renewed without a failure, and with OIDC on one tenant a
  person's PKCE sign-in, which reads and writes by the user's grants and renews by its refresh token,
  and a user without grants, who reads nothing. Its stack
  (`packages/connectors/c8/c8-adapter/test/support/cluster-settings.json`) runs `camunda/camunda`
  8.9 and 8.10 on H2 or Elasticsearch, without security, with Basic or with OIDC (Keycloak); the
  suite skips unless `PULSE_ENGINE_IMAGE` names `camunda/camunda`, so one leg runs at a time.
  `c8:up` starts the same stack seeded for manual runs. The matrix covers Self-Managed on H2 and
  Elasticsearch, no OpenSearch, no other relational database and no SaaS cluster; its twelve legs
  and their last results are in `docs/vscode/camunda8.md`, the page that tells users what is tested.
- CI runs the suite (`.github/workflows/engines-camunda8.yml`, owner decision 2026-11-28 on #531's
  licence question: conformance runs of the `camunda/camunda` images in this repository's CI are
  fine). A pull request that concerns Camunda 8 runs the H2 legs on 8.9 and 8.10, the tenant laws
  with Basic among them, never one from a fork; the nightly run adds Elasticsearch and OIDC with
  the tenant laws. The check `Engines` reads the pull request legs, so a regression against a real
  cluster fails the pull request that makes it.
- The error-path goldens (`packages/connectors/c8/c8-adapter/test/goldens/`) pin what the adapter
  reports on loopback engines over the real `fetch`: the cases the MCP server, the CLI and the C7
  adapter pin, under their names, with the answers a Camunda 8.9 cluster and Keycloak give (a
  bearer token from a token endpoint where the others send a fixed one; passthrough not
  reachable), and the cases of Camunda 8 alone: a token endpoint's refusal and its hold, a rate
  limit's wait, the one renewal of a refused token, the version floor, the `/v2` hint for
  Operate's address and a cluster without secondary storage
  (`packages/connectors/c8/c8-adapter/test/__golden__/error-paths/README.md`).
  `scripts/error-path-goldens.test.mjs` holds its case list and first table to the other surfaces',
  and to the MCP server's Camunda 8 goldens its second table, its case file and cluster world below
  their headers (`apps/mcp-server/test/engine-goldens/error-cases-c8.ts`,
  `apps/mcp-server/test/engine-goldens/c8-cluster-world.ts`) and each case's failure, so a change to
  one changes the other in the same commit.
- Two profiles that name the same client of the same cluster with different secrets, audiences or
  scopes replace each other's token source, so each of their reads asks for a token.

## Decision log

- 2026-11-05: read-only first, on the floor 8.9 (#543, Thomas Heinrichs).
- 2026-11-15: the wire on `@miragon/pulse-http` and its OAuth client instead of #543's own HTTP
  seam and grant; the adapter is a package of the c8 family (#617).
- 2026-11-15: the reads of #543 as readers over the REST client, the root cause by engine-core's
  `RootCauses`; a capped search for a container's own incidents keeps the cluster's counts, with
  no new field in engine-core (#617).
- 2026-11-15: the runtime answers the contract read-only and `C8Adapter` is the package's plug,
  with links into Operate; a token source per cluster and client, which a changed secret, audience
  or scopes replaces (#617).
- 2026-11-15: the conformance kit on a local cluster (#543's matrix, Thomas Heinrichs), with no
  CI job until #531 (#617).
- 2026-11-15: error-path goldens under the names of the other surfaces with the answers of a
  Camunda 8 cluster, plus the cases of Camunda 8 alone, among them #543's token wording and version
  floor (#617).
- 2026-11-15: both editor hosts read `camunda8` profiles through this adapter, read-only, signed in
  with none, Basic or client credentials (#543, Thomas Heinrichs); the cluster's texts mask the
  client secret too; the Operate of a SaaS cluster gets its links (#617).
- 2026-11-15: a cluster's 401 to a client's token says what to check and where to enter the client
  again, and the token texts say how long the token endpoint's hold lasts (#617).
- 2026-11-15: a cluster's 401 to a connection without a login says to add one with Set
  credentials, without the cluster's internal detail (#617).
- 2026-11-15: all twelve legs of the matrix pass (8.9.28 and 8.10.9, H2 and Elasticsearch, none,
  Basic and OIDC), recorded in the user docs, which claim no more than they prove (#617).
- 2026-11-17: the REST client, the version floor, the readers and the mappings of #543 (Thomas
  Heinrichs) move into `@miragon/pulse-c8-core`, a family core with a transport port that carries
  fields only; the adapter keeps its wire and its words, and the MCP server's engine module is the
  core's second consumer to come (#617).
- 2026-11-17: the runtime of #543 (Thomas Heinrichs) moves into c8-core as `C8Runtime`, and c8-core
  decides the kind of each failure (`C8Failures`), so one failure is one kind on every surface; the
  adapter is a plug that brings its wire, its words and its BPMN dialect (#617).
- 2026-11-29: the conformance kit runs in CI (`Engines (Camunda 8)`) since the owner settled the
  licence question of #531 on 2026-11-28: H2 for a pull request that concerns Camunda 8 (the
  camunda8 scope of `scripts/ci-scopes.mjs`), Elasticsearch and OIDC nightly, never for a pull
  request from a fork; the 2026-11-15 entry's "no CI job" no longer holds.
- 2026-11-30: a container's row whose incident search stops counting says it stays undivided
  (`undivided` of `ElementStatistics`, admitted by the rule, the owner's decision Q7 of #767), as
  does every row with an incident of a version whose diagram is missing or too long to read; every
  surface shows the sum as incidents together, the split unknown and the running count a lower
  bound. The 2026-11-15 entry's "no new field in engine-core" no longer holds.
- 2026-12-06: a cluster's jobs are searched and counted, those without retries apart, as members
  of `C8Runtime` ahead of the contract (#841, J2): open by no `endTime` and a state other than
  `ERROR_THROWN`, the filters and the order proven on 8.9.28 and 8.10.9 with H2, without security,
  with Basic and with Basic and tenants, and with Elasticsearch without security, where 8.9 cleared
  the element of some of the failed jobs, which ones as the exporter's batches fell.
- 2026-12-08: the adapter retries an incident's job where its target writes (#842, S4; the owner's
  answer W12 (a) of that day: the server and the editors write to a cluster in one train, and a
  cluster signed in with client credentials is no person's login under the `WritePolicy`). This
  reverses the 2026-11-05 entry's "read-only first" for this one write: `commands` answers the
  retry port where a profile says `"readOnly": false` and no port elsewhere. The retry has the
  meaning of Camunda 7's (W2 (a)): an incident of a `*_NO_RETRIES` type alone, its job's retries
  set to 1, then the incident resolved; its laws pass on 8.9.28 and 8.10.9 with H2 and Basic, so
  `IncidentRetries` entered engine-core by the rule.
- 2026-12-09: the adapter changes an instance's variable where its target writes (#842, S9; the
  owner's answers W1 (b) and W8 (a)): `commands` answers the variable port beside the retry port,
  under the same `WritePolicy`. A cluster keeps no type, so the change sets one variable in the
  instance's own scope (`local`) as the JSON text the editor holds, every digit kept, and refuses a
  type; it reads the instance first, since a probe on 8.9.28 and 8.10.9 found that a key of a
  partition the cluster lacks answers 503. Its laws pass there with H2 and Basic, so
  `VariableChanges` entered engine-core by the rule.
- 2026-12-09, later: the adapter cancels one root instance where its target writes (#842, S8; the
  owner's answers W8 (a), W10 (a) and W11 (a)): `commands` answers `InstanceCancellations`, a port
  outside `ProcessCommands`, beside the retry and the variable ports. It reads the instance first,
  refuses one that is not running and a called one, naming its root, since a cluster cancels a root
  instance alone, requires a reason, as every dialect does, which the cluster keeps nowhere, and
  sends the minted `operationReference` alone. The runtime view's connection leaves it out, since
  its panels cancel in bulk, which a cluster does not take, so the editors cancel nothing on a
  cluster and no panel calls it, only its tests. Its laws pass on 8.9.28 and 8.10.9 with H2, Basic
  and the writer's `CANCEL_PROCESS_INSTANCE`, so `InstanceCancellations` entered engine-core by the
  rule.
- 2026-12-12: a person's sign-in reads as its own (the owner's decisions of that day on a
  `camunda8` profile with `oauth`, the sign-in of #929 for a cluster in Pulse for VS Code and the
  CLI). The wire sent `signedIn` tokens since #937, worded as a client's; now its end asks to sign
  in again and reaches c8-core as an expired token, and the cluster's 401 gets a hint of its own.
  A probe on 8.9.28 and 8.10.9 with Keycloak 26.8.2 found that a cluster takes a person's PKCE
  token as a user where its client ID claim is `client_id`, reads and writes what the user's
  authorizations allow, and takes the same token as the client `azp` names where that is the
  claim, with empty lists and a 403 on a write; Camunda's `prefer-username-claim` makes a token
  that holds both claims a user's. A 403 keeps c8-core's hints, since the adapter cannot tell
  which of these a cluster does.
- 2026-12-12, later: the editors' write line names the reference a write sends (#942, point 1;
  the owner's answer of that day). The runtime view's `EngineCommands` gained an optional
  `withOperationReference(reference)`, the same writes each sending that reference, which the C8
  adapter answers. The host kit's `WriteAudit` mints a reference per write by the MCP server's
  rule and runs the write on those commands, so its line and the cluster's record name the same
  number. Engine-core's write ports stay without one: Camunda 7 sends none, and engine-core admits
  only what two dialects answer alike. A write bound so reads the cluster's version again, as each
  write of the MCP server does.
- 2026-12-12, later that day: the OIDC legs hold the probe (owner decision that day). The shared
  stack takes a token's client from `client_id` instead of `azp`, not a security variant of its
  own: Keycloak 26.8.2 writes `client_id` into a client's token alone, so the clients stay clients
  and a person's token is the user's. Its realm holds a public client with PKCE and two users,
  alice with a user's grant to read and change and bob without one; on one tenant the suite signs
  them in as Pulse for VS Code does, posting Keycloak's login form to the mapped port, since the
  form names the frontend the cluster checks a token's issuer by. They pass on 8.9.28 and 8.10.9;
  with tenants they skip, since no tenant holds the users.
