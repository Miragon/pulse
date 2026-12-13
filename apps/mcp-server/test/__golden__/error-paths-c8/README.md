# Error-path goldens of the MCP server on Camunda 8

What the server reports when a Camunda 8 cluster's call fails, pinned byte for byte. The test is
`apps/mcp-server/test/engine-goldens/error-paths-c8.golden.test.ts`; it boots the real app
(`createApp`) over one `camunda8` profile and a board that names it alone
(`ENGINE_BOARDS_DIR`), against a loopback engine
(`apps/mcp-server/test/engine-goldens/fake-c8-cluster.ts`) that is the cluster and, at Keycloak's
path on the same origin, its token endpoint, under a clock the test holds (`Date`, which the token
source's hold and renewal and the board's floor read). Each case opens a board over that one
engine (`engine_open_cockpit` view `board`) unless it names its own probes. The cases and the
answers that make them are `apps/mcp-server/test/engine-goldens/error-cases-c8.ts`, a copy of the
C8 adapter's
(`packages/connectors/c8/c8-adapter/test/goldens/error-cases.ts`), and the world they build on is
`apps/mcp-server/test/engine-goldens/c8-cluster-world.ts`, a copy of the adapter's world; the
adapter's README (`packages/connectors/c8/c8-adapter/test/__golden__/error-paths/README.md`)
explains each answer. The world answers the searches of the process definitions and their
statistics empty, so a board that reads the cluster shows its engine ready with totals of 0. The
engine list over a Camunda 8 engine beside a Camunda 7 one is an output golden
(`apps/mcp-server/test/__golden__/outputs/engine_list_engines-c8.json`).

A golden holds the case, the profile and the secret variables it boots with, and per probe the
tool and its arguments, `atSecond` where a case moves the clock (seconds after the first call), the
adapter's call it `matches`, its `failure`, what the model reads and the requests the engine saw
(`sent`, with the Authorization they carried; a token request with its form). For a board that is
its facts (`facts`, the model's text, whose engine names only its failure code) and the board the
view renders (`board`, whose failed engine carries the message with its hint). The requests go out
one after another up to the last read of the cluster's version (a token, the version, a renewed
token, the version again) and stand in that order; the board's reads after it run in parallel and
stand sorted. Ports read `127.0.0.1:<port>`. The golden file sorts every object's keys.

The same failure per case: `matches` names the C8 adapter's call (`describeEngine`,
`listDefinitions`, or `getInstanceDetail` with its key) at the same second, and `scripts/error-path-goldens.test.mjs`
holds the probe's `failure` (the board's engine's failure code, the failure a tool error leads
with, else none) to that call's failure in the adapter's golden of the same case, for every case
both surfaces pin. A board's engine fails at its first read, the cluster's version, as
`describeEngine` does, and so does the diagram's XML feed, whose tool error leads with the
failure's code. Where the adapter asks for an instance alone, the board's version read passes as
the adapter's does, and neither fails; the model reads an instance by its key on its instance
screen (`engine_get_screen`), whose code for an instance the cluster knows not
(`UNKNOWN_INSTANCE`) is no failure, as the adapter's read returns none, inspects it
(`engine_inspect_process_instance`) and reads its variables (`engine_get_process_instance_variables`),
whose `NOT_FOUND` is none either, nor a name the instance lacks. A cluster without
secondary storage passes the version read and fails the board's engine at its definitions, as
the adapter's instance read fails. A cluster whose statistics hold more rows than c8-core reads
fails the engine screen, as the adapter's `listDefinitions` fails, while the board's engine
passes as `describeEngine` does and counts nothing it could not read.

Never edit a golden by hand. An intended change runs
`pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update` (refused in CI) and
commits the diff. The words are the server's own
(`packages/connectors/engine/engine-connector/src/lib/engine/c8-errors.ts`); only
the failure codes are held to the adapter's. A fixed bearer token on a `camunda8` profile is no
case: the boot refuses that profile, which the test pins beside the table.

The network codes (ECONNREFUSED, ENOTFOUND, DEPTH_ZERO_SELF_SIGNED_CERT) come from Node, not from
the server; they are checked with Node 22.23.4 (CI runs the newest Node 22) and 24.15.0.
`dns-failure` needs a resolver that answers `.invalid` with NXDOMAIN.

The steps are those of the Camunda 8 plan of #617 for the server (8.1 to 8.10); step 8.7 pinned
these goldens. A later step that changes one names itself in its row's last column.

| Case | Status | What the golden shows, or why there is none | Changes in step |
| ---- | ------ | ------------------------------------------- | --------------- |
| `redirect` | pinned | a 302 to a login page on a host of its own: the board's engine fails `misconfigured`, its target without the query and the hint that the url must be the REST root ending in `/v2`, nothing followed; a target on the cluster's or the token endpoint's host is named by whose host it is, never by its URL (`apps/mcp-server/test/c8-profile-urls.e2e.test.ts`) | none planned |
| `unauthorized-none` | pinned | a cluster with Basic security asked without credentials: `unauthorized` with the cluster's detail and the hint to set auth in the engine's profile, its secret in an `ENGINE_SECRET_*` variable | none planned |
| `unauthorized-basic` | pinned | the same to Basic `demo`/`demo-secret` (`passwordEnv`), the header as sent: the configured credentials were rejected | none planned |
| `unauthorized-bearer` | pinned | client credentials: the token endpoint issues a token, the cluster refuses it with a 401 without a body: `unauthorized` with the hint to check the client's rights and `auth.audience`, a changed client ID or secret in the profile or its variable; the token is younger than 30 s, so one request goes out | none planned |
| `unauthorized-passthrough` | not reachable | the server forwards no caller's token to a Camunda 8 cluster: a `camunda8` profile signs in with none, Basic or client credentials | |
| `wrong-rest-root` | pinned | the url lacks `/v2`, and the cluster answers `/topology` with its own 404: `misconfigured` with the `/v2` hint alone, never the Camunda 7 root hint; the diagram's XML feed fails alike, its tool error `[misconfigured]` with the hint after the message | 8.11: the XML feed's probe |
| `missing-resource` | pinned | the cluster knows no instance `9007199254740993`: its instance screen (`engine_get_screen`) reads the cluster's version, asks for the instance by its key and answers `UNKNOWN_INSTANCE`, no failure, as the adapter's `getInstanceDetail` returns no detail; its inspection (`engine_inspect_process_instance`) by that key answers `NOT_FOUND` alike, saying the cluster answers as exported; an id the cluster gives no instance (a UUID) is refused, `INVALID_SELECTION`, before anything is sent; and by the business key `ORD-1001`, which the case's searches find on two orders and on the instance the first called, `AMBIGUOUS_SELECTION` names the two orders after the two searches of 11, the running and the ended, not the called instance, which carries its caller's business ID; its variables (`engine_get_process_instance_variables`) by that key answer `NOT_FOUND` after the instance's read and its scope's search, saying where an instance is found by its business key, and by a UUID `INVALID_SELECTION` with nothing sent | #694: the instance screen; #841 M1: the inspection; M3: the variables |
| `engine-text-echoes-secret-basic` | pinned | a 500 whose detail echoes the Basic value, the password, a token and a client secret: `engineFailure`, the configured password and Basic value read `***`, the rest stays, the message on one line and cut after 500 characters | none planned |
| `engine-text-echoes-secret-bearer` | pinned | the same 500 to the token the endpoint issued: the token and the client secret read `***`, though the secret went to the token endpoint alone | none planned |
| `deadline-exceeded` | pinned | a cluster that never answers, the profile's `timeout` 300 ms: `unreachable`, the deadline named | none planned |
| `unreachable` | pinned | a closed loopback port: `unreachable`, ECONNREFUSED | none planned |
| `tls-failure` | pinned | a self-signed certificate: `unreachable`, the handshake failed, so nothing was sent | none planned |
| `dns-failure` | pinned | a host under `.invalid`: `unreachable`, ENOTFOUND | none planned |
| `too-large-response` | pinned | a Content-Length above 64 MiB: `unexpectedResponse` before the body is read | none planned |
| `basic-password-euro` | pinned | Basic as UTF-8: the board reads the cluster, the header as sent | none planned |
| `path-value-dot` | pinned | "." and ".." are no key: the diagram's XML feed (`engine_bpmn_xml_data`) answers no XML after the version read and asks nothing more | none planned |
| `double-slash-root` | pinned | a url ending in `//`: the slashes are trimmed, the board reads the cluster | none planned |
| `token-line-break-inside` | pinned | the token endpoint issues a token with a line break inside: no Bearer token (RFC 6750), so `unexpectedResponse`, and nothing goes to the cluster | none planned |
| `token-line-break-trailing` | pinned | a token that ends in a line break is refused alike: the server takes a token as the endpoint issues it | none planned |
| `integer-beyond-2-53` | pinned | the board reads instances by search, so this case adds the world's instance to every instance search: its key `9007199254740993` keeps its digits in the tile, and in its inspection by its business key, which reads it by that key, its variable `big` its digits `9223372036854775807` with the cluster's JSON beside them (`valueJson`), which tells the number from a string, as in its variables (`engine_get_process_instance_variables`), where a name it lacks is refused after the search by that name, read whole (`truncateValues=false`), and in its instance screen (`engine_get_screen`), whose `valueJson` holds them, kind `integer` | #841 M1: the inspection; M3: the variables; #919: the JSON beside the digits, the instance screen |

The cases of Camunda 8 alone, the second table of the C8 adapter's README: a token endpoint that
refuses or holds, the renewal of a refused token, the version floor, the `/v2` hint for Operate's
address, a cluster without secondary storage, a read past the 10,000 rows c8-core reads at once,
and a write the cluster refuses, on a server with OAuth in the admin toolset, its profile
`"readOnly": false` (`write-cases-c8.ts`, `error-paths-c8.writes.golden.test.ts`):
`engine_retry_incident` of the world's open incident, then `engine_change_variable` (`amount` to
250) and `engine_cancel_process_instance` of the world's instance, the cancel called again with its
plan's token after its plan (the token masked as `<plan token>`), each probe matching the adapter's
call (`retryIncident`, `setVariable`, `cancelInstance`) but the read-only refusals, which the
adapter does not reach. A cluster answers no 409 to a change of an instance's own variables, so
`write-conflict` holds the retry and the cancel.

| Case | Status | What the golden shows, or why there is none | Changes in step |
| ---- | ------ | ------------------------------------------- | --------------- |
| `token-endpoint-refusal` | pinned | Keycloak's 401 `unauthorized_client`: `unauthorized` with the hint to check `auth.clientId` and the secret's variable, and that the server asks again a minute after the last answer; at 59 s the refusal holds and nothing is sent, at 61 s the endpoint is asked again | none planned |
| `token-endpoint-rate-limit` | pinned | a 429 with `Retry-After: 30`: `engineFailure`, asked again 30 seconds after the last answer; at 29 s nothing is sent, at 31 s a token and the board's reads | none planned |
| `unauthorized-renewed` | pinned | the cluster takes the second token only: the first board fails after one request with the hint of `unauthorized-bearer`; at 31 s the old token earns the one renewal, and the board reads the cluster | none planned |
| `unauthorized-after-the-one-retry` | pinned | the cluster takes no token: at 31 s the attempt with the renewed token fails too, and no third token is asked for | none planned |
| `version-below-the-floor` | pinned | a cluster on 8.8.12: `misconfigured`, "Pulse reads Camunda 8.9 or newer", the engine named at its end as in every other failure | 8.11: the engine named |
| `url-of-operate` | pinned | the profile's url is Operate's address (`/operate`): the cluster's 404 and the `/v2` hint alone | none planned |
| `no-secondary-storage` | pinned | the cluster answers its version and every other read with a 403: the board's engine fails `misconfigured` at its definitions with the secondary storage hint, never a ready engine with empty tiles, and its tiles read nothing | 8.11: the engine failed |
| `statistics-past-10000-rows` | pinned | the instance statistics of every process hold more than 10,000 rows: the engine screen (`engine_get_screen`) reads 20 pages of 500 and fails `unexpectedResponse` with c8-core's sentence and the engine, as the adapter's `listDefinitions` does, never processes whose counts stop at 10,000 rows; the board's engine stays ready with its running and with-incident counts unknown (`null`), never 0 | #767 A1: the case |
| `write-forbidden` | pinned | each write answered 403: `[forbidden]` with the hint naming the grant the write needs (`UPDATE_PROCESS_INSTANCE` for the retry and the variable change, `CANCEL_PROCESS_INSTANCE` for the cancel), after the version, the incident or the instance and the write, the retry with no resolution | #842 S5: the case; #942: the variable change and the cancel |
| `write-conflict` | pinned | the job's update and the cancel answered 409 `INVALID_STATE`: `[rejected]` with the cluster's detail | #842 S5: the case; #942: the cancel |
| `write-backpressure` | pinned | each write answered 503 `RESOURCE_EXHAUSTED`: `[engineFailure]`, not applied, nothing sent again | #842 S5: the case; #942: the variable change and the cancel |
| `write-timeout` | pinned | each write answered 504: `[engineFailure]`, saying once that the cluster may have applied it | #842 S5: the case; #942: the variable change and the cancel |
| `write-read-only` | pinned | the cluster's profile leaves `readOnly` out beside one that says false: each write without `engine` goes to it as the default and fails `ENGINE_READ_ONLY`, saying why, the cancel at its plan, and nothing is sent | #842 S5: the case; #942: the variable change and the cancel |

The cases of the server's own tools, which no other surface has, in
`apps/mcp-server/test/engine-goldens/tool-cases-c8.ts` with no call of the adapter's to match: a
ticket draft (`engine_format_incident_issue`) of an incident the cluster lists no open one by, of a
key it knows no incident by, and of a Camunda 7 incident's id. Each refusal's code is the server's
own, so none is a failure.

| Case | Status | What the golden shows, or why there is none | Changes in step |
| ---- | ------ | ------------------------------------------- | --------------- |
| `incident-resolved` | pinned | the cluster answers the incident by its key as `RESOLVED`: after the version read the draft asks for it as an open incident, then for its text, which the cluster still gives, and refuses it with `INCIDENT_NOT_OPEN`, saying the cluster lists no open incident by it, the reasons it may have (resolved, not yet open, of a version the cluster no longer answers) and where the open ones are listed | #841 M4: the case |
| `incident-of-a-version-gone` | pinned | the cluster answers the incident as `ACTIVE` and its version with its 404 `NOT_FOUND`: the contract reads no open incident, so the same refusal with the same words, never "no longer open" of an incident that is | #841 M4: the case |
| `incident-unknown` | pinned | the cluster answers the key with its 404 `NOT_FOUND`: the two reads of `incident-resolved`, then `UNKNOWN_INCIDENT`, the cluster knowing no incident with this key | #841 M4: the case |
| `incident-id-of-camunda-7` | pinned | `inc-1` is no key: `INVALID_SELECTION` with what the tool takes on a cluster, and nothing is sent, the token and the version read included | #841 M4: the case |
