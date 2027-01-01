# Development

The CLI lives in `apps/cli` of the Pulse repository, the workspace package `@miragon/pulse-cli`.
It goes through the repository's gates like every other package; this page covers what is
particular to it. The rules for agents that change it are in `apps/cli/AGENTS.md`.

## Commands

Run them from the repository root. `pnpm check` (build, typecheck, test, lint, format) is
the bar for every change; the CLI's own scripts run one part of it, and `pnpm test:one` runs
single test files while you iterate:

```sh
pnpm install --frozen-lockfile
pnpm --fail-if-no-match --filter @miragon/pulse-cli build
pnpm test:one apps/cli/src/util.test.ts
pnpm --fail-if-no-match --filter @miragon/pulse-cli test
pnpm --fail-if-no-match --filter @miragon/pulse-cli catalog
pnpm --fail-if-no-match --filter @miragon/pulse-cli third-party-licenses
pnpm --fail-if-no-match --filter @miragon/pulse-cli test:engines
```

`test:engines` runs the Testcontainers suites against the built CLI (Docker or Podman, `build`
first). `PULSE_CLI_IT_ENGINES=operaton` picks engines (`operaton`, `cibseven` and `camunda8`, a
Camunda 8 cluster on H2 whose image `PULSE_ENGINE_IMAGE` and security `PULSE_C8_SECURITY` name;
all when unset), `PULSE_CLI_IT_SKIP_PACK=1` skips the tarball test,
`PULSE_CLI_IT_BINARY=<absolute path>` tests a standalone executable and
`PULSE_CLI_IT_CLI=<script>` another entry script.

## Standalone executable and container image

Both start from one bundle, `build:standalone` (`apps/cli/tsdown.standalone.config.ts`): a
CommonJS file, commander inlined, the only main script format Node.js 24 single executables run.

- `build:exe` (`apps/cli/scripts/build-exe.ts`) writes the preparation blob with
  `node --experimental-sea-config` (with V8 code cache), copies the running `node` binary, injects
  the blob with [postject](https://github.com/nodejs/postject), signs the copy ad hoc on macOS and
  keeps that Node.js's `LICENSE` for the archive and the release. It needs an official Node.js 24
  build (nodejs.org, nvm, fnm, Volta, setup-node; the `.nvmrc` says 22): it refuses a Homebrew or
  distribution build, whose shared libraries the copy would need on every machine. The code cache
  only works on the platform that built it, so every target builds on its own runner.
- `apps/cli/Dockerfile` copies the bundle and the licences onto distroless Node.js 24; the build
  runs nothing on the target platform, so a multi-platform build needs no emulation.
- `apps/cli/scripts/smoke-test.sh <command...>` checks a packaging without an engine (version,
  help, catalog, dry-run, stdin, a network error).

```sh
pnpm --fail-if-no-match --filter @miragon/pulse-cli build:standalone
pnpm --fail-if-no-match --filter @miragon/pulse-cli build:exe
apps/cli/scripts/smoke-test.sh apps/cli/build/bin/pulse-cli-macos-arm64
PULSE_CLI_IT_BINARY="$PWD/apps/cli/build/bin/pulse-cli-macos-arm64" PULSE_CLI_IT_ENGINES=operaton pnpm --fail-if-no-match --filter @miragon/pulse-cli test:engines
docker build -t pulse-cli apps/cli && apps/cli/scripts/smoke-test.sh docker run --rm -i pulse-cli
```

## Catalog generation

The command surface is data, not hand-written code:

1. `packages/connectors/c7/c7-core/spec/api.json` is the one OpenAPI spec of the Camunda 7 REST
   API; c7-core's `generate` applies its `patches.json` (RFC 6902, a `test` guard and a `reason`
   each) for every reader: the catalog, c7-client's SDK and c7-core's route table.
2. `catalog` (`apps/cli/scripts/generate-catalog.ts`, `apps/cli/scripts/catalog`) turns it into the
   one catalog of every engine, `apps/cli/src/generated/catalog.json`: operations with group,
   command name, aliases, effect, parameters, body and response descriptions, plus the referenced
   schemas. Naming overrides live in `apps/cli/scripts/catalog/overrides.ts`, summaries in
   `apps/cli/scripts/catalog/summaries.ts` and `apps/cli/scripts/catalog/summary-overrides.ts`,
   effects in c7-core's route table (`packages/connectors/c7/c7-core/scripts/effects.ts`). It fails
   on unresolvable `$ref`s, unknown HTTP methods or routes and non-unique names or summaries.
3. The catalog is committed; `apps/cli/scripts/catalog/render.test.ts` fails on a stale one. At
   runtime the same catalog drives registration, help, `describe`, input building and body
   validation, so help, docs and behavior cannot drift apart.

## Architecture

```text
src/bin/        entry point and the Node runtime (I/O, timers, loopback server, browser, lock file, shell)
src/cli/        commander wiring and the utility commands; the only layer that imports commander
src/operation/  input building, variables, dates, guards, request building, execution, pagination
src/workflow/   the workflow commands on @miragon/pulse-c7-core and the plan file format @miragon/pulse-migration-plan (bundled): its text, waiting (pure)
src/engine-port/ what the CLI needs from an engine: EnginePort, ClusterPort and EngineAdapter (types only)
src/engines/    one adapter per engine (operaton, cibseven, camunda7, camunda8) and the list of them (pure)
src/api/        one folder per engine API; camunda7-rest builds catalog and port, camunda8-rest c8-core's transport port (pure)
src/docs/       commands, describe, examples, workflow docs and the agent guide (pure)
src/catalog/    catalog access, schema helpers, body validation (pure)
src/config/     config resolution and profile editing (pure), file store, project files, read with @miragon/pulse-profile (bundled)
src/auth/       auth providers around the transport's credential (none, basic, bearer with JWT expiry, token commands, OAuth and client credentials on @miragon/pulse-http/oauth; pure)
src/http/       the engine client on @miragon/pulse-http (bundled) and the wording of what fails
src/output/     JSON, tables, field projection, errors, secret masking (pure)
scripts/        catalog generator, licence list, standalone executable build, packaging, smoke test
test/           fakes for unit tests, Testcontainers engine suites
```

The overview with diagrams is in [Architecture](architecture.md), the decisions in
[Architecture decisions](adr/). The `cli-*` rules of `.dependency-cruiser.cjs` hold the layering
(`pnpm lint:architecture` cruises `apps/cli/src`, `pnpm lint:architecture:cli` its `scripts/` and
`test/`): no cycle (a type-only one included), only `src/bin` imports `src/cli`, only `src/cli`
imports commander, the pure layers import no Node built-in (WebCrypto and the timers are
globals), `workflow` knows engines only through `src/engine-port`, only they,
`src/operation/{dates,variables}.ts` and `src/http/errors.ts` import c7-core, only
`src/api/camunda8-rest` and `src/engines/camunda8` c8-core and engine-core (by their main entries),
only `src/{http,auth,operation}` and `src/api/camunda8-rest` the transport, only `src/config` the
profile format, only
`src/workflow` the plan file format, only the adapters `src/api`, only `auth login` reaches the
interactive login (so no other command can wait for a person), and only `src/catalog/catalog.ts`
and the adapters read the catalog.

## Quality gates

- **TypeScript** strict (`apps/cli/tsconfig.json`), **ESLint** with the CLI's blocks of
  `eslint.config.mjs`: typescript-eslint `strictTypeChecked`, complexity 10, 300 lines per file
  (400 for tests), 60 lines per function, 20 statements, depth 3, 4 parameters. **Prettier**,
  **knip** on every issue type (`pnpm lint:deadcode`, `pnpm lint:deadcode:exports`).
- **vitest** with v8 coverage floors of 98 % for lines, statements and functions and 95 % for
  branches (`apps/cli/vitest.config.ts`); they only rise, at most 3 points under the measurement.
  Goldens pin, byte for byte, what `pulse status`, `pulse inspect` and `pulse wait` (on a cluster)
  print and what the CLI writes for the engine failures their README lists
  (`apps/cli/src/cli/goldens/`, the files and cases in `apps/cli/test/__golden__/`); they run
  `fakeRuntime` with the real `fetch` against loopback engines, and `dns-failure` asks the system
  resolver.
- **fast-check** property tests for naming, patches, variable parsing, dates, query building,
  projection, table width, config and auth precedence, PKCE, token expiry, the token cache, body
  validation and secret masking.
- **StrykerJS** mutates what the CLI bundles (c7-core's workflow rules, engine-core's root-cause
  rule, the profile format, the transport) nightly in CI, not the CLI's own code (owner decision
  2026-11-04).
- **Testcontainers** suites against CIB seven and Operaton, with and without Basic auth, behind
  Keycloak and an Envoy JWT gateway for OAuth, through the workflow commands, plus a test of the
  packed tarball. CI runs them, the packaging smoke tests and `claude plugin validate --strict` on
  a push to `main` and a pull request in the `cli` CI scope. On a cluster of the kit's world, on
  8.9 and 8.10, `apps/cli/test/integration/camunda8.it.test.ts` runs `pulse ping`, `pulse status`
  and `pulse inspect` held to c8-core's recordings, `pulse wait` and a refused command;
  `Engines (Camunda 8)` runs it without a sign-in and with Basic for a pull request in its
  `cli-camunda8` scope, with client credentials, a bearer token and a person's `pulse auth login`
  nightly (Keycloak's endpoints, no issuer). The plugin evals call the model on your account, so
  they run locally: `claude plugin eval apps/cli/skills/pulse-cli --no-publish`.

## Ground rules

The rules for a change (docs move with the code, documented commands are tested, generated files,
commits) are in `apps/cli/AGENTS.md`.
