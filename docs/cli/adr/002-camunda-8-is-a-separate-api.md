# 2. Camunda 8 is a separate API

## Context

Users ask whether the CLI works with Camunda 8. Camunda 8 is not a fork of Camunda 7: it has its
own REST API (the Orchestration Cluster API, `/v2`), other resources (process instances by key,
jobs without external tasks, searches with cursors) and other authentication. The catalog of the
CLI is generated from the Camunda 7 REST API spec, and the workflow commands use its operations by
id. Pulse's other clients already read a cluster through `@miragon/pulse-c8-core`, the Camunda 8
family's core, over a transport port each one brings.

## Decision

**Camunda 8 is a second dialect, not a fourth engine of the Camunda 7 REST API.** Its flavor
`camunda8` selects the adapter `src/engines/camunda8`, which builds c8-core's `C8Runtime` over
`src/api/camunda8-rest`: c8-core's transport port on the CLI's own client, so auth, `-H`,
`--timeout`, `--verbose` and masking apply as on Camunda 7. Every request reads.

**No generated `/v2` catalog.** The CLI reads a cluster through c8-core's reads, never a command
per operation: writes are out, and the spec is under the Camunda License 1.0 while the CLI is MIT.

**The adapter names its dialect, every command the dialects it serves.** On a cluster `ping`,
`status`, `inspect`, `wait` and `auth` run, and so do the commands that read no engine; every other
command fails with `DIALECT_NOT_SERVED` before it sends. `status`, `inspect` (both the server's too)
and `wait` are c8-core's. The commands reach a cluster through `ClusterPort` (`src/engine-port`),
whose failures arrive as the CLI's errors: c8-core decides the kind, the CLI keeps its wire's code,
and c8-core's own cases (a cluster below 8.9, an answer of another shape) are `CONFIG`.

**The profile goes per dialect.** A `camunda8` profile takes none, Basic auth, a person's login, a
bearer token and client credentials, names no process engine, and its URL defaults to
`http://localhost:8080/v2`. `pulse config` edits client credentials one setting at a time and gives
no profile an auth type its flavor does not take. A token of client credentials lives in the token
directory, so runs share it, and so does the hold of a failed token request.

**Since 2026-12-12 `pulse auth login` reaches a cluster too** (owner decision): a person's token
reads what the user's authorizations allow, and the CLI still writes nothing there.

## Consequences

- c8-core and engine-core's main entry are bundled, imported only in the two c8 layers
  (`.dependency-cruiser.cjs`); the bundle still imports only commander and Node built-ins.
- A new read of a cluster is a member of `ClusterPort` and a call of c8-core, never a catalog
  operation.

## Rejected alternatives

- **Camunda 8 as patches on the Camunda 7 spec.** The differences are not renamed fields but
  another resource model. The patches would replace most of the spec.
- **A generated `/v2` catalog.** It would bring writes and the spec's licence into an MIT package,
  and a cluster's numbers would not be the ones Pulse's other clients show.
