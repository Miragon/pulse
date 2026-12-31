# Error-path goldens of the CLI on Camunda 8

What the CLI writes when a read of a Camunda 8 cluster fails, pinned byte for byte. The test is
`apps/cli/src/cli/goldens/error-paths-c8.golden.test.ts`; it runs the CLI (`run`, the fake
runtime with the real `fetch`) with `PULSE_CLI_FLAVOR=camunda8` against loopback clusters
(`apps/cli/test/support/loopback-engine.ts`) and runs `pulse ping`, which reads the cluster's
topology behind c8-core's version floor, unless a case names its own command lines. One case runs
it once more with `-o table`, the error as a person reads it. `missing-resource` runs `pulse inspect`
too, the command that names an instance. Where the reads of `pulse status`
meet a case (a version by its key, keys beyond 2^53, searches, statistics), the case runs it, over
`apps/cli/test/support/status-cases-c8.ts` where the case needs an open incident or statistics page
after page, which the shared answers do not hold; its clock stands still, so it reads the cluster in
0 ms. The cases and the
cluster answers that make them are `apps/cli/test/support/error-cases-c8.ts`, a copy of the C8
adapter's (`packages/connectors/c8/c8-adapter/test/goldens/error-cases.ts`), and the world they
build on is `apps/cli/test/support/c8-cluster-world.ts`, a copy of the adapter's world;
`scripts/error-path-goldens.test.mjs` holds the copies equal, and the adapter's README
(`packages/connectors/c8/c8-adapter/test/__golden__/error-paths/README.md`) explains each answer.

A golden holds the case, the environment it runs with (`config`), and per command line the exit
code, stdout and stderr (as lines: joined with a line break they are the bytes) and the requests
the cluster saw (`sent`, sorted, with the Authorization they carried). Ports read
`127.0.0.1:<port>`. Each command line names its round, the reads it starts before any answer, and
the cluster answers none before they all arrived; `pulse status` names two, the topology and then
the three reads that wait for it.

The CLI keeps the code its wire gives a failure, as on Camunda 7: a redirect is `HTTP_REDIRECT`
(exit 3), a 401 `UNAUTHORIZED` (exit 4), a 404 `NOT_FOUND` (exit 5), a 5xx
`HTTP_SERVER_ERROR` (exit 7), no answer `NETWORK` or `TIMEOUT` (exit 8). c8-core decides the kind
of each failure and adds what holds on every surface: the hint that the URL must be the REST root
of the cluster and end in `/v2`. Its own cases are `CONFIG` (exit 3), a cluster below 8.9 among
them.

Never edit a golden by hand. An intended change runs
`pnpm --fail-if-no-match --filter @miragon/pulse-cli golden:update` (refused in CI) and commits
the diff. The MCP server (`apps/mcp-server/test/__golden__/error-paths-c8`) and the C8 adapter
(`packages/connectors/c8/c8-adapter/test/__golden__/error-paths`) pin the same cases under the
same names, in the same two tables.

The network codes (ECONNREFUSED, ENOTFOUND, DEPTH_ZERO_SELF_SIGNED_CERT) come from Node, not from
the CLI; they are checked with Node 22.23.5 and 24.15.0. `dns-failure` needs a resolver that
answers `.invalid` with NXDOMAIN.

| Case | Status | What the golden shows, or why there is none | Changes in step |
| ---- | ------ | ------------------------------------------- | --------------- |
| `redirect` | pinned | a 302 to a login page: `HTTP_REDIRECT`, exit 3, the target without its query, nothing followed | none planned |
| `unauthorized-none` | pinned | a cluster with Basic security asked without credentials: `UNAUTHORIZED`, exit 4, the ways to sign in to a cluster; as JSON and as text | none planned |
| `unauthorized-basic` | pinned | the same to Basic `demo`/`demo-secret`, the header as sent: the user's credentials were rejected | none planned |
| `unauthorized-bearer` | pinned | an OIDC cluster's 401 without a body to a bearer token from PULSE_CLI_TOKEN (the adapter's token comes from client credentials, whose refusals the CLI pins in the second table): `UNAUTHORIZED` with the bearer token's hint | none planned |
| `unauthorized-passthrough` | not reachable | the CLI has no caller whose token it could forward: passthrough is the MCP server's alone | |
| `wrong-rest-root` | pinned | the URL lacks `/v2`, and the cluster answers `/topology` with its own 404: `NOT_FOUND`, exit 5, with the `/v2` hint; as JSON and as text | none planned |
| `missing-resource` | pinned | `pulse status` of a cluster whose one open incident names a version the cluster answers with its 404 `NOT_FOUND`: exit 0, the incident counted (`rootIncidentsTotal` 1, the process's `incidents` 1, `warning`) and grouped under its own process with its finding, the version unknown, so the groups sum to the total; the contract still lists no incident of a version gone (the MCP server's `incident-of-a-version-gone`); `pulse inspect` of an instance the cluster answers with its 404: `NOT_FOUND`, exit 5, the cluster has none, running or ended; every other command that names a resource refuses a cluster before sending (`path-value-dot`) | decision 25 of #841: grouped under its process, as `engine_status` groups it |
| `engine-text-echoes-secret-basic` | pinned | a 500 whose detail echoes the Basic value, the password, a token and a client secret: `HTTP_SERVER_ERROR`, exit 7, the configured password and Basic value read `***`, the rest stays, the message cut after 500 characters | none planned |
| `engine-text-echoes-secret-bearer` | pinned | the same 500 to a bearer token from PULSE_CLI_TOKEN: the token reads `***` | none planned |
| `deadline-exceeded` | pinned | PULSE_CLI_TIMEOUT=300 against a cluster that never answers: `TIMEOUT`, exit 8 | none planned |
| `unreachable` | pinned | a closed loopback port: `NETWORK`, exit 8, ECONNREFUSED; as JSON and as text | none planned |
| `tls-failure` | pinned | a self-signed certificate: `NETWORK` with the certificate hint | none planned |
| `dns-failure` | pinned | a host under `.invalid`: `NETWORK` with the host name hint | none planned |
| `too-large-response` | deferred | the CLI reads any answer whole and sets the transport no cap (plan 2.4), so an answer of any size only succeeds; pinned once a cap arrives | |
| `basic-password-euro` | pinned | Basic as UTF-8: the topology read succeeds, the header as sent | none planned |
| `path-value-dot` | pinned | `pulse process-instance get .` and `..` on a cluster: `DIALECT_NOT_SERVED`, exit 3, before anything is sent | none planned |
| `double-slash-root` | pinned | a URL ending in `//`: the slashes are trimmed, the topology read succeeds | none planned |
| `token-line-break-inside` | pinned | a bearer token with a line break inside is refused as CONFIG, exit 3, without echoing it, and nothing goes to the cluster | none planned |
| `token-line-break-trailing` | pinned | a trailing line break is trimmed: the topology read succeeds | none planned |
| `integer-beyond-2-53` | pinned | `pulse status` of the same cluster, the version answered: the instance `9007199254740993` keeps its digits in its group's `processInstanceIds`, the version `9007199254741009` in the request for it; the transport keeps every digit of an integer beyond 2^53 (`apps/cli/src/api/camunda8-rest/transport.test.ts`) | none planned |

The cases of Camunda 8 alone: a token endpoint that refuses or holds, the renewal of a refused
token, the version floor, the `/v2` hint for Operate's address, a cluster without secondary
storage, a read past the 10,000 rows c8-core reads at once, and a write the cluster refuses, which
the CLI never sends: it writes to no cluster. The token cases sign in with
client credentials at the cluster's token endpoint and run `pulse ping` as runs of one machine,
which share the token directory, at the seconds a probe names (`atSecond`): the hold of a failed
token request and the stored token reach every later run.

| Case | Status | What the golden shows, or why there is none | Changes in step |
| ---- | ------ | ------------------------------------------- | --------------- |
| `token-endpoint-refusal` | pinned | Keycloak's 401 `unauthorized_client` for a wrong secret: `UNAUTHORIZED`, exit 4, with the hint to check the client ID and the secret's variable and when the endpoint is asked again; the run at 59 s fails alike and sends nothing, the one at 61 s asks again | none planned |
| `token-endpoint-rate-limit` | pinned | a 429 with `Retry-After: 30`: `RETRY_LATER`, exit 8; the run at 29 s sends nothing, the one at 31 s gets a token and reads the cluster | none planned |
| `unauthorized-renewed` | pinned | the cluster takes the second token only: the first run fails after one request with the hint of the client's token, since the token is young; the run at 31 s sends the stored token, which earns the one renewal, and the read succeeds | none planned |
| `unauthorized-after-the-one-retry` | pinned | the cluster takes no token: at 31 s the attempt with the renewed token fails too, and no third token is asked for | none planned |
| `version-below-the-floor` | pinned | a cluster on 8.8.12: `CONFIG`, exit 3, "Pulse reads Camunda 8.9 or newer" with the hint to point the URL at such a cluster | none planned |
| `url-of-operate` | pinned | the URL is Operate's address (`/operate`): the cluster's 404, `NOT_FOUND`, exit 5, with the `/v2` hint | none planned |
| `no-secondary-storage` | pinned | the cluster answers its topology, so `pulse ping` succeeds: it reads no search; `pulse status` fails at its first search, the processes: `CONFIG`, exit 3, with c8-core's sentence and hint, the cluster's 403 and the request in the details | none planned |
| `statistics-past-10000-rows` | pinned | the instance statistics of every process hold more than 10,000 rows: `pulse status` reads 20 pages of 500, each the next 500 processes, and lists those it read, pulse-process-7 among them, as a lower bound (`definitionsAtLeast`, named in `truncated`), exit 0, its verdict from the incident search; of a named process (`--process-definition-key`) it reads that process's versions and its statistics by version alone, none of the 20 pages | decision 26 of #841: a lower bound, a named process's statistics alone |
| `write-forbidden` | not reachable | the CLI writes to no cluster | |
| `write-conflict` | not reachable | the CLI writes to no cluster | |
| `write-backpressure` | not reachable | the CLI writes to no cluster | |
| `write-timeout` | not reachable | the CLI writes to no cluster | |
| `write-read-only` | not reachable | the CLI writes to no cluster | |
