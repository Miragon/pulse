# Camunda 8

Pulse for VS Code and [Pulse for Orca](../orca/index.md) read Camunda 8 from 8.9 on through its
Orchestration Cluster REST API (`/v2`): processes, instances, incidents, variables and where an
instance waits, with badges on the diagram. They write the [retry](#retrying-an-incident) of an
incident and the [change](#changing-a-variable) of a variable, where a profile allows it; a cluster
below 8.9 shows a problem naming its version. The MCP server reads one
[in the chat and its web app](../mcp/camunda8.md); the CLI pings one, reads its status, inspects and
awaits instances ([in the terminal](../cli/engines.md#camunda-8)).

## A profile

```json
{
  "profiles": {
    "c8-test": {
      "url": "https://camunda.example.com/v2",
      "cockpitUrl": "https://camunda.example.com/operate",
      "flavor": "camunda8",
      "auth": {
        "type": "clientCredentials",
        "tokenEndpoint": "https://login.example.com/realms/camunda/protocol/openid-connect/token",
        "clientId": "pulse",
        "audience": "camunda"
      }
    }
  }
}
```

`url` is the cluster's REST root and ends in `/v2`; another root, such as Operate's address, gets a
problem that says so. `cockpitUrl` adds _Open in Operate_ when it ends in `/operate`, on SaaS
`https://<region>.api.camunda.io/<cluster id>/operate`; `*.operate.camunda.io` is due to go in 8.10.
In VS Code, _Pulse: Add Engine…_ asks for each value (for SaaS those Camunda Hub shows), checks
it, lists all for review and appends the profile to `.pulse.json`: a file's only profile so far
stays the default, named in `defaultProfile`.

| The cluster's API                               | `auth.type` in the profile                                                              | _Set Credentials_ asks for                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Unprotected                                     | `none`, or no `auth`                                                                    | nothing, Pulse sends no credentials                                             |
| Basic authentication                            | `basic`                                                                                 | a username and a password                                                       |
| OIDC (Keycloak, Entra ID, Okta, …)              | `clientCredentials` with `tokenEndpoint`; `clientId`, `audience` and `scopes` as needed | the client ID and secret, or the secret alone when the profile names `clientId` |
| OIDC, [signing you in](#signing-in-as-a-person) | `oauth` with `issuer`, or `authorizationEndpoint` and `tokenEndpoint`, and `clientId`   | nothing: Pulse for VS Code opens the login page in your browser                 |

`audience` and `scopes` (a list, each scope once) go to the token endpoint as you write them; Entra
ID, for example, needs a `.default` scope. A secret never sits in `.pulse.json`, and Pulse reads
none from your CLI config: _Add Engine_ or _Set Credentials_ (in Orca the panel's login form) keeps
it in the editor's secret storage, bound to the origins of `url` and `tokenEndpoint`, and asks again
when either moves. Pulse sends it over `https` only, or to this machine (`localhost`, `127.0.0.1`,
`[::1]`), and refuses a token endpoint that is no `http` or `https` URL or carries credentials or a
fragment.

## Signing in as a person

In Pulse for VS Code a profile with `oauth` signs you in to a Self-Managed cluster with OIDC as on
[Camunda 7](./configuration.md#engines): in your browser, as a public client with PKCE (a profile
that names a client secret is refused), the tokens kept in VS Code's secret storage. Camunda 8 SaaS
gives Pulse no client for that: use `clientCredentials` there, as _Add Engine_ writes it. Pulse for
Orca signs no one in. The cluster's operator sets up:

- a public client: standard flow, PKCE `S256`, the redirect URI `http://127.0.0.1/callback` (Pulse
  listens on any free port, or on `redirectPort` for a login service that checks it);
- the cluster's audience in the token: Keycloak ignores `audience`, so add an audience mapper;
- `offline_access` for the refresh (Pulse asks for `openid offline_access` unless `scopes` says
  otherwise; on Keycloak the realm's default roles hold it);
- claims that make the token the user's, not its client's: a client ID claim a user's token lacks
  (`client-id-claim` under `camunda.security.authentication.oidc`), on Keycloak `client_id`, not
  `azp`, which a user's token holds too. `prefer-username-claim`, which Camunda's guide for Entra ID
  sets, takes every token with a username as a user's, on Keycloak a service account's too;
- the user's [authorizations](#what-the-login-may-read).

Taken as its client's, the token reads empty lists and a write gets 403. A signed-in person writes
where the profile says `"readOnly": false`.

## What the login may read

With authorizations on, Pulse needs `READ_PROCESS_DEFINITION`, `READ_PROCESS_INSTANCE` and
`READ_USER_TASK` on the resource `PROCESS_DEFINITION` with the id `*`, and a client or Basic login
never more, so give it a client or user of its own; a person signed in reads with their own. Without them the cluster answers searches with empty lists, not an
error, so Pulse can't tell "nothing deployed" from "not allowed" and says both. Both writes need
`UPDATE_PROCESS_INSTANCE` on the same resource; without it the cluster refuses with 403, and the
problem names that permission.

## Retrying an incident

A cluster profile is read-only unless it says `"readOnly": false`. Then _Retry_ on an incident
follows the rules of every [write](./usage.md#writes): beyond this machine only with a person's
Basic login or sign-in, never with client credentials. It retries an incident whose job ran out of
retries (`JOB_NO_RETRIES`, its listener and ad-hoc sub-process kinds): Pulse sets the job's retries
to 1 and resolves the incident, both requests under one `operationReference`, and a worker runs the
job again once it activates it. Any other incident offers no _Retry_: fix its cause, then resolve it
in Operate. If resolving fails after the retries were set, the problem says so, also of an incident
resolved already that the export still showed open. A 504 or a proxy's 503 may have applied, and the
problem says so. Nothing is sent again.

## Changing a variable

Where the profile writes, an instance's own variable offers its editor by the same rules. A cluster
keeps no type: Pulse sets the variable in the instance's own scope, never one around it, as the JSON
the editor holds, every digit of a number past 2^53 kept. A value the cluster cut offers no editor,
and an instance that ended is refused. The list shows the new value once the cluster has exported
it, a few seconds later.

A write's line in the output channel "Pulse" names the `operationReference` it sends to the cluster,
as `ref=`.

The C8 adapter answers the cancel of a root instance too, with the rules of the chat's
[`engine_cancel_process_instance`](../mcp/camunda8.md#a-profile), and its suite proves it with
`CANCEL_PROCESS_INSTANCE`; the editors offer no cancel on a cluster yet, since theirs cancels
several instances at once, which a cluster's single cancel is not.

## Tokens

With client credentials Pulse keeps one token per cluster and client in memory and renews it
shortly before it expires. A refused token request is not repeated for a minute unless the client,
its secret, audience or scopes change; a login service that fails or times out (5xx, 408, 425) is
asked again after 5 s, a rate limit after its `Retry-After`; a token request waits the profile's
`timeout`, 30 s at most. The problem says what to check (the client ID or secret, the token
endpoint, audience or scopes) and when Pulse asks again. A client secret or token a cluster quotes
in an error shows as `***`. A sign-in's tokens Pulse renews with the refresh token before they
expire; a refresh token the login service refused is never sent again: sign in again with _Set
Credentials_.

## What differs from Camunda 7

| In the views        | On Camunda 8                                                                                                                                                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Counts              | On Elasticsearch a count can stop at 10,000 and then reads `≥ 10,000` or `10k+`; running counts of the engine, a process or a version stay exact up to 10,000 processes or versions; a container with over 10,000 incidents of its own shows its incidents together, its running a lower bound |
| Variable conditions | No greater than, less than or date conditions: the API refuses them on variable values                                                                                                                                                                                                         |
| Incidents           | The worker's error or the engine's error message, with its root cause, instead of a stack trace                                                                                                                                                                                                |
| Fresh data          | Searches read an export that lags the cluster by a few seconds, so a new instance can read as not found until the next refresh, and a retried incident as open                                                                                                                                 |
| Long histories      | An instance shows its newest 10,000 element runs and says that a list is cut off; where it waits comes from its active elements                                                                                                                                                                |
| Large clusters      | Past 10,000 processes or 10,000 versions of one, the list fails: `<engine> answered in an unexpected way.` and `The cluster holds more than 10,000 …, more than Pulse reads at once.`                                                                                                          |
| Wait states         | At an event-based gateway Pulse names the message the instance waits for, not a signal or a timer beside it; a user task without `zeebe:userTask`, which runs as a job, waits as a user task, assigned and due as its job says                                                                 |
| Tenants             | Every tenant the login may read (with multi-tenancy those it is assigned to, `<default>` too), without a picker: a key in several tenants is a process in each, with its own versions                                                                                                          |

## What is tested

The conformance kit of the engine contract proves the adapter on a cluster in Testcontainers
(`packages/connectors/c8/c8-adapter/test/c8-conformance.engine.test.ts`): its 83 read laws, its 2
job laws, its 2 retry laws, its 4 variable laws, its 4 cancel laws and with tenants its 8 tenant laws, the recorded board's and screens'
numbers over the kit's world, the wait states and what each login reads. On 2026-11-29 every leg passed with the 57
read laws of that day, one at a time (the time includes starting the containers). The twelve added
since passed on 2026-12-01 on H2 on both versions, without security and with Basic and tenants, and
so did the two tenant laws added that day with Basic and tenants (85 of 85); the nightly legs run
them from the merge on. The three jobs search checks of 2026-12-06 passed on both versions: on H2 84
of 84 without security, 86 of 86 with Basic and 91 of 91 with tenants, on Elasticsearch 84 of 84
without security. The job laws of that day passed on both versions too: on H2 89 of 89 without
security, 91 of 91 with Basic and 97 of 97 with tenants, on Elasticsearch 89 of 89 without security.
The four variable laws of 2026-12-07 and the check of long values past the cluster's preview passed
on both versions, with the user task search's checks of that day: on H2 97 of 97 without security,
99 of 99 with Basic and 105 of 105 with tenants, on Elasticsearch 97 of 97 without security. The
three task laws and the tenant law of the open tasks, later that day, passed on H2 on both
versions: 100 of 100 without security, 102 of 102 with Basic and 109 of 109 with tenants. The law
of a task list without a part and the three checks of job-worker user tasks, last that day, passed
on H2 on both versions: 104 of 104 without security, 106 of 106 with Basic and 113 of 113 with
tenants. The law of a user task wait's task, held over job-worker user tasks too, after them,
passed on H2 with Basic on both versions: 108 of 108. The 2 retry laws of 2026-12-08, with a
writer and a login that only reads refused, passed on H2 on both versions with Basic, 111 of 111,
and without security, 108 of 108 (the reader's check skipped), and on 8.10.9 with tenants, 119 of
119, and with OIDC, 114 of 114. The 3 variable laws of 2026-12-09, with a login that only reads
refused, passed on H2 with Basic on both versions, 115 of 115, and the 4 cancel laws that day, a
reader refused alike, 120 of 120. The fourth variable law, of 2026-12-11, passed on 8.10.9 on H2
without security, 116 of 116 (the reader's checks skipped). The last column says when CI runs a
leg:

| Camunda | Secondary storage | Security | Passed   | Time  | With tenants   | In CI                       |
| ------- | ----------------- | -------- | -------- | ----- | -------------- | --------------------------- |
| 8.9.28  | H2                | none     | 66 of 66 | 21 s  | needs a login  | pull requests               |
| 8.9.28  | H2                | Basic    | 68 of 68 | 46 s  | 71 of 71, 56 s | with tenants, pull requests |
| 8.9.28  | H2                | OIDC     | 71 of 71 | 53 s  | 74 of 74, 56 s | nightly, with tenants too   |
| 8.9.28  | Elasticsearch     | none     | 66 of 66 | 57 s  | needs a login  | nightly                     |
| 8.9.28  | Elasticsearch     | Basic    | 68 of 68 | 86 s  | not run        | no                          |
| 8.9.28  | Elasticsearch     | OIDC     | 71 of 71 | 108 s | not run        | no                          |
| 8.10.9  | H2                | none     | 66 of 66 | 26 s  | needs a login  | pull requests               |
| 8.10.9  | H2                | Basic    | 68 of 68 | 48 s  | 71 of 71, 52 s | with tenants, pull requests |
| 8.10.9  | H2                | OIDC     | 71 of 71 | 68 s  | 74 of 74, 74 s | nightly, with tenants too   |
| 8.10.9  | Elasticsearch     | none     | 66 of 66 | 87 s  | needs a login  | nightly                     |
| 8.10.9  | Elasticsearch     | Basic    | 68 of 68 | 91 s  | not run        | no                          |
| 8.10.9  | Elasticsearch     | OIDC     | 71 of 71 | 82 s  | not run        | no                          |

A leg runs the read laws, the board and the wait states, plus one read without credentials on an
unprotected API, three checks with Basic (no login, a wrong password, a login without permissions)
or six with OIDC on Keycloak 26.8.2 (the same three with a client and its secret, one token across
rebuilt connections and parallel reads, no second token request after a refused secret, a
short-lived token renewed). Elasticsearch is 9.5.5 on a single node, H2 runs in memory. With tenants
(multi-tenancy, which needs a login) the suite creates two, assigns the logins to them and seeds the
tenant world last. On 2026-11-29 the MCP server's own wire passed its 60 on each of the six legs CI
runs it on ([its tests](../mcp/camunda8.md#what-is-tested)).

That is all the matrix covers: no OpenSearch, no other relational database and no SaaS cluster,
which takes the same profile with its API client's token endpoint and audience, untested. With
OIDC on one tenant a person signs in too, as Pulse for VS Code hands the sign-in: the stack takes a
token's client from the claim `client_id`, so the cluster takes a Keycloak user's PKCE token as the
user's, which reads what the client reads, renews by its refresh token and passes the retry and
variable laws by the user's grants, while a user without grants reads nothing. With `azp` as the
claim, as a probe of 2026-12-12 found, the cluster takes that token as the client's. These 10
checks passed on H2 and Elasticsearch on both versions on 2026-12-12, 134 of 134, and with tenants
the suite passed as before, 132 of 132. CI runs the legs since
[#531](https://github.com/Miragon/pulse/issues/531) (`Engines (Camunda 8)`), beside
a fake REST API and the transport's loopback engine, and the e2e below: OIDC on 8.10 for a pull
request; nightly none and Basic on 8.10, OIDC on 8.9. A pull request from a fork runs none.

## Try it on a local cluster

From a clone, with Docker or Podman: `sandbox:c8:open` opens a shop on two seeded clusters in VS
Code (`apps/vscode/sandbox-c8/README.md`), and `c8:up` starts the tests' stack on fixed ports, seeds
a small world with incidents and prints its profile and login, which Pulse for VS Code's e2e reads:

```sh
pnpm --filter @miragon/pulse-c8-adapter run c8:up -- --security oidc   # none, basic or oidc; --storage elasticsearch; --tenancy multi with basic or oidc, after pnpm exec turbo run build --filter=@miragon/pulse-c8-adapter...
pnpm --filter pulse-cockpit run test:e2e:c8:docker   # a real VS Code in Docker, Set Credentials included; on oidc Add Engine too
pnpm --filter @miragon/pulse-c8-adapter run c8:down
```
