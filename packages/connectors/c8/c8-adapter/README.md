# C8 adapter

The C8 adapter of Pulse's runtime view (`packages/core/runtime-view`): Camunda 8 from 8.9 on,
SaaS and Self-Managed, read through the Orchestration Cluster REST API (`/v2`), behind the engine
contract of `@miragon/pulse-engine-core`. It reads, and it writes two things, the retry of an
incident (#842 S4) and the change of an instance's variable (#842 S9), where a profile says
`"readOnly": false`; it answers the cancel of a root instance there too (#842 S8), which the
runtime view offers nowhere yet, since its cancel is the bulk one. Private: the editor hosts
(`apps/vscode`, `apps/orca`) bundle it through their composition roots. It is the adapter of the
c8 family (`adapters-own-their-family` in the repository's `.dependency-cruiser.cjs`) and shares
no code with the C7 adapter: what both need lives in engine-core, the runtime view's ports and the
transport. The reads themselves are its family's core, `@miragon/pulse-c8-core`
(`packages/connectors/c8/c8-core`): the runtime with the kind of each failure, the REST client
with its checked views, the readers and the mappings, over a transport port this adapter's wire
implements. The adapter is a plug: its wire, its words and its BPMN dialect.

Its one export is `C8Adapter`, the plug of the runtime view's ports: `runtime(connection)` gives
c8-core's `C8Runtime` over the connection's transport and the adapter's words, which answers the
engine contract read-only (no writes, no migration planning, ordering and date conditions
refused, counts that may be a lower bound), `webUi(url)` the links
into Operate, `bpmn` the vocabulary of Camunda 8's BPMN files (`C8BpmnDialect`, over
`zeebe-bpmn-moddle`) for the runtime view's model reader, `cli` nothing, and
`commands(connection)` engine-core's `IncidentRetries`, `VariableChanges` and
`InstanceCancellations` (c8-core's
`C8Commands`, each write sending the `operationReference` the runtime view's host kit hands it
through `withOperationReference`, which the editors' write line names, else one minted from 53
random bits by `src/commands/operation-references.ts`) where
the connection says its profile writes (`readOnly: false`), nothing on any other. It
holds the wire (`src/wire`: `CamundaWire` over `@miragon/pulse-http`, the profile's `timeout`
(else 60 s; a token request at most 30 s) and 64 MiB on a read-only connection, one that writes
for the commands alone, none, Basic,
a bearer token from `clientCredentialsTokens` of `@miragon/pulse-http/oauth`, one token source
per cluster and client kept by
`ClientCredentialsSources`, or the renewing tokens of a person's sign-in, which the host hands it), the transport c8-core's REST client sends through (`src/rest`:
`CamundaHttp`, which implements c8-core's `CamundaTransport` and copies the fields of each
failure, and `CamundaRequestError`, the wire's error with its words, which say that a write cut
after it left may have applied, as the transport said) and the words of failures
whose kind c8-core decides (`src/errors`: `ErrorTranslation.wordsOf`, the runtime's `wordsOf`, and
`TokenTexts`). `CamundaTransports` builds the transport of a connection over the adapter's one set
of token sources, so a composition root builds the adapter once per process. Thomas Heinrichs
built the adapter in #543; this package re-lands it on the shared transport.

The conformance kit of the contract (`@miragon/pulse-engine-core/testing`) proves it on a local
Camunda 8 cluster in Testcontainers (`test/c8-conformance.engine.test.ts`, `test:engines`): the
read laws on the kit's world, seeded by c8-core's `C8WorldSeed` (`@miragon/pulse-c8-core/testing`)
from the Zeebe diagrams of `packages/connectors/c8/c8-core/world` over this package's cluster
calls (`test/support/seed-world.ts`), the recorded board's numbers over that world, the wait
states an instance names, what each login reads, c8-core's jobs search on a process of its own
(`test/support/job-search.ts`: every filter, the order, the open jobs and those without retries),
a string and an object past the preview of a value the cluster keeps, listed cut among an
instance's own variables and read whole by their names (`test/support/variable-preview.ts`), the
job laws on the kit's job world, seeded by c8-core's `C8JobSeed`, c8-core's user task search on
another process (`test/support/task-search.ts`: every filter, oldest first, a completed and a
canceled task left out), its job-worker user tasks on c8-core's `world/job-worker-task.bpmn`
(`test/support/job-worker-tasks.ts`: the jobs search lists their jobs and the user task search
does not, the count holds them, a search that cannot list one is a part, and the instance waits at
each as at a user task, the assignee and due date from its job, named by the job's key and
creation, the kit's law of a user task wait's task held over it) and, on a cluster with
multi-tenancy, the tenant laws on the kit's tenant world, and last the retry laws on the
command world's retry part, seeded by c8-core's `C8RetrySeed`, retried by a login with a writer
grant and refused as `forbidden` for one that only reads (`test/support/incident-retries.ts`), then
the variable laws on its variable part, seeded by `C8VariableSeed`, changed alike
(`test/support/variable-changes.ts`), then the cancel laws on the cancel world, seeded by
`C8CancelSeed`, cancelled by the writer with `CANCEL_PROCESS_INSTANCE` and refused as `forbidden`
for the reader (`test/support/instance-cancellations.ts`). With OIDC on one tenant a person signs in
last, as Pulse for VS Code hands the sign-in (`test/support/person-sign-in.test-support.ts`: PKCE at
the mapped Keycloak, its login form posted there instead of to `KC_HOSTNAME`): the realm's user
alice reads what the reader reads, renews by her refresh token and passes the retry and variable
laws by her user's grant, and bob, a user without grants, reads nothing
(`test/support/person-checks.ts`). The stack takes a token's client from `client_id`, which only a
client's token holds, so the cluster takes a person's token as the user's, never as the client
`azp` names.
`test/support/cluster-settings.json` holds the stack: `camunda/camunda` 8.9 and 8.10, H2 or
Elasticsearch as secondary storage, no security, Basic or OIDC with Keycloak
(`test/support/keycloak-realm.json`), multi-tenancy off or on. The suite skips
unless `PULSE_ENGINE_IMAGE` names `camunda/camunda`. CI runs it in `Engines (Camunda 8)`
(`.github/workflows/engines-camunda8.yml`): H2 without security, then with Basic and tenants, on
8.9 and 8.10 for a pull request that concerns Camunda 8 (never one from a fork), Elasticsearch and
OIDC with tenants nightly. `pnpm test` holds the suite in place
(`test/architecture/engine-config.test.ts`): at least one engine test, an engines config that
runs every one and switches none off, and CI's two steps that run it, each setting every variable
the cluster's start reads from the field of its leg.
`c8:up` starts the same stack by hand on fixed ports, seeds a small world of its own from the same
diagrams and prints the engine as a profile of `.pulse.json` with its login; `c8:down` removes it.
`node scripts/c8.mjs profile --security <s>` prints that profile alone, which Pulse for VS Code's
`test:e2e:c8` reads. Its helpers (`packages/connectors/c8/c8-adapter/scripts/local-cluster.mjs`,
the package's `./local-cluster` entry: its ports, the containers, the cluster's REST calls and the
wait for its leader) start and seed the clusters of Pulse for VS Code's Camunda 8 sandbox too
(`apps/vscode/sandbox-c8/README.md`).

A board's numbers hold without a cluster too: over c8-core's recorded answers (`C8_BOARD_ENGINE`,
served by the transport's `startRecordedEngine`) it builds exactly the board the recording
expects, whose numbers are those of the kit's own world (`test/c8-board-numbers.test.ts`), compared
by `BoardFigures` of `@miragon/pulse-board/testing`, the one rule every surface's board suites
compare by. Over c8-core's recorded screen answers (`C8_SCREEN_ENGINE`) it builds exactly the
engine screen, the two instance screens, the three process screens and the instance list of
`@miragon/pulse-screens` the recording expects, whose
figures are those of the kit's own world and of the C7 adapter's recorded screens
(`test/c8-screen-numbers.test.ts`, compared by `ScreenFigures` of `@miragon/pulse-screens/testing`;
the conformance suite reads them live too).
Its wire passes the transport's conformance cases it can express
(`test/wire/transport-cases.test.ts`), and its error-path goldens (`test/goldens/`) pin what it
reports for the failures the MCP server, the CLI and the C7 adapter pin, made with a Camunda 8
cluster's answers, and for those of Camunda 8 alone: a token endpoint's refusal and hold, the
renewal of a refused token, the version floor, the `/v2` hint and a cluster without secondary
storage (`test/__golden__/error-paths/README.md`; an intended change runs `golden:update`, never a
hand edit). Its closed-world dependency rules are
`.dependency-cruiser.cjs` (`pnpm lint:architecture:c8-adapter`; only the wire imports the
transport, by its main entry and `./oauth`); the decisions behind it are
`apps/vscode/docs/adr/c8-adapter.md`.

```sh
pnpm --filter @miragon/pulse-c8-adapter test   # the wire against a fake REST API and the transport's loopback engine, the goldens, coverage floors
pnpm --fail-if-no-match --filter @miragon/pulse-c8-adapter golden:update   # rewrite the error-path goldens (refused in CI)
pnpm exec turbo run build --filter=@miragon/pulse-c8-adapter...   # once, before the engine suite or c8:up with tenants
PULSE_ENGINE_IMAGE=camunda/camunda:8.9.28 PULSE_C8_STORAGE=h2 PULSE_C8_SECURITY=oidc \
  pnpm --filter @miragon/pulse-c8-adapter run test:engines   # one leg; needs podman/docker
PULSE_ENGINE_IMAGE=camunda/camunda:8.10.9 PULSE_C8_SECURITY=basic PULSE_C8_TENANCY=multi \
  pnpm --filter @miragon/pulse-c8-adapter run test:engines   # a leg with tenants
pnpm --filter @miragon/pulse-c8-adapter run c8:up -- --security oidc --storage elasticsearch
pnpm --filter @miragon/pulse-c8-adapter run c8:down
```

`PULSE_C8_STORAGE` is `h2` (the default) or `elasticsearch`, `PULSE_C8_SECURITY` `none` (the
default), `basic` or `oidc`, `PULSE_C8_TENANCY` `single` (the default) or `multi`: the cluster's
multi-tenancy on, which it refuses on an unprotected API, so with `basic` or `oidc` only; the suite
then creates the tenants `pulse-north` and `pulse-south` through the cluster's REST API, assigns its
logins to them and to `<default>`, seeds the world into `<default>` and, after every other check,
the kit's tenant world with its instances through c8-core's `C8TenantSeed`, for the 8 tenant laws.
`c8:up` takes the same as `--storage`, `--security` and `--tenancy` (with `multi` it seeds the
tenants and the kit's tenant world's deployments through `C8TenantSeed` too, from the build above)
and starts the newest image of `cluster-settings.json` unless `PULSE_ENGINE_IMAGE` names another,
with Podman, else Docker, unless `PULSE_CONTAINER_TOOL` names one (`docker` in CI, whose runner has
both).
Run one leg at a time: an Elasticsearch leg needs about 3 GB more memory than an H2 leg. The legs
cover Self-Managed on H2 and Elasticsearch: no OpenSearch, no other relational database and no
SaaS cluster. The last run of all twelve, and of those with tenants, is in
`docs/vscode/camunda8.md`, which tells users what is tested: a change to the stack or the suite
runs them again and updates that table.
