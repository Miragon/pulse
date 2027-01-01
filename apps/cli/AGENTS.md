# AGENTS.md (apps/cli)

Rules for agents working on the CLI, the workspace package `@miragon/pulse-cli`. The root
`AGENTS.md` holds the repository's gates and the package rules; its architecture invariants are
written for the MCP server, so this file holds the CLI's own. The pages for people are in
`docs/cli/`, the development guide in `docs/cli/development.md`.

## What the CLI is

- One command per REST operation of a Camunda 7 engine (Operaton, CIB seven, Camunda 7), plus
  the workflow commands (inspect, wait, advance, retry, deploy, status, plan-migration), and
  `pulse ping`, `pulse status`, `pulse inspect` and `pulse wait` on a Camunda 8 cluster (flavor
  `camunda8`, read without a catalog). The commands are data: one generated catalog,
  `apps/cli/src/generated/catalog.json`, serves every engine (what it is made of and what reads it:
  the development guide's [Catalog generation](../../docs/cli/development.md#catalog-generation)).
- AI first: it never asks a question, previews every write (`--dry-run`), needs `--yes` to
  delete, has a read-only mode, and writes its answers as JSON and its errors as one JSON line on
  stderr with a documented exit code. A change to any of that is a change to the docs.
- One runtime dependency, commander. The workflow domain and engine REST rules,
  `@miragon/pulse-c7-core` (`packages/connectors/c7/c7-core`, the core of the Camunda 7 REST
  dialect family c7), the profile format, `@miragon/pulse-profile` (`packages/core/profile`), the
  transport, `@miragon/pulse-http` (`packages/core/http`), and the migration plan format,
  `@miragon/pulse-migration-plan` (`packages/core/migration-plan`, private, the file
  `pulse plan-migration` writes), the Camunda 8 family's core, `@miragon/pulse-c8-core`
  (`packages/connectors/c8/c8-core`), and the engine family's core, `@miragon/pulse-engine-core`
  (the contract c8-core answers in and c7-core's one dependency), are devDependencies that tsdown
  bundles; everything else that ships is the code in `apps/cli/src/`. `@bomb.sh/tab`, which reads
  the commander program for shell completion (`pulse completion <shell>`, the hidden
  `pulse complete -- <words>`), is a devDependency that tsdown bundles too. The built bundle
  imports only commander and Node built-ins (`scripts/published-imports.test.mjs` reads
  `apps/cli/dist`), and stays within its shrink-only ceiling
  (`apps/cli/test/__golden__/bundle-budget.json`, the root's Contracts). The npm bundle leaves
  out every comment of the sources but legal ones and is not minified (owner decision
  2026-11-12), so a comment that is not a legal one costs the budget nothing; the line rolldown
  writes where each module starts (`// src/errors.ts`) stays, so a new source file costs one. The
  standalone bundle keeps the same comments (`apps/cli/scripts/bundles.test.ts` holds both).

## Layers

The layers of `apps/cli/src` and what each may import are the development guide's
([Architecture](../../docs/cli/development.md#architecture)), held by the `cli-*` rules and
`CLI_BUNDLES` of the root `.dependency-cruiser.cjs`, whose messages say where code belongs.
Nothing of the MCP or UI stack enters the CLI.
Every command that runs names the API dialects whose engines it serves, as the server's tools do:
`subcommand` (`apps/cli/src/cli/command.ts`) takes the mark, and a group (`commandGroup`) runs
nothing and carries none. The program's preAction hook refuses a run whose adapter speaks another
(`EngineAdapter.dialect`) with `DIALECT_NOT_SERVED` (exit 3) before the action reads stdin or
opens a session (`apps/cli/src/cli/dialects.ts`); `apps/cli/src/cli/dialects.test.ts` fails on a
command that runs without a mark.
The packages return data (next steps, error reasons, a profile's problems, a failure's reason);
`next-text.ts` and `error-text.ts` in `apps/cli/src/workflow/`,
`apps/cli/src/config/profile-problems.ts` and `apps/cli/src/http/client.ts` and `errors.ts` word
them as the CLI prints them; `pulse plan-migration` calls c7-core's migration planning rules
through `renderedAsync`, so an engine answer they cannot read is CONFIG (exit 3), and writes its
file only through the format's `MigrationPlanText`, never with the engine's ids or words.

Every engine request goes out through the transport (`createClient` and `send` in
`apps/cli/src/http/client.ts`, over the connection `clientOf` in `apps/cli/src/cli/session.ts`
maps the resolved configuration onto), which holds the wire's rules (the root `AGENTS.md`'s
invariant 7, "One transport"); the CLI's connection sets no cap on an answer and names the secret
extra headers the transport masks beside the password, the Basic value and the token, and the CLI
cuts an engine's message after 500 characters. `send` also notes each write in the log of writes
(`apps/cli/src/cli/write-log.ts`), whose lines hold no value, header or answer and which never fails
a command (`apps/cli/src/cli/write-log.test.ts`). An auth provider wraps the
transport's credential (`AuthProvider.credential`: Basic from the package, a bearer token whose
source is the CLI's) and keeps the CLI's preview and hints. The workflow commands send through
c7-core's `routedTransport`, whose route table is the catalog. A `--verbose` trace shows the
secrets only with `--show-secrets`: the CLI is the one caller that sets the transport's
`revealSecrets` (`scripts/trace-secrets.test.mjs`). The OAuth client protocol is the
transport's too, `@miragon/pulse-http/oauth`: discovery, PKCE, the callback's check, the token and
revocation requests on the same wire (the client's own credentials read `Basic ***` in a trace,
also with `--show-secrets`), and the renewal of a login (`refreshingTokens` over the token cache,
which `apps/cli/src/auth/oauth/store.ts` maps onto the package's `TokenStore`), of a token
command's token (`commandTokens`) and of client credentials (`clientCredentialsTokens`
with the client's secret in the form, over the client's file of the token directory,
`apps/cli/src/auth/oauth/client-store.ts`, which also keeps the hold of a failed token request
for every run, decision 17 of #841), all by the shared policy `EXPIRY`; whether a cached token or a
bearer JWT has expired and whether a refresh token can renew it are the package's rules too
(`isExpired`, `canRefresh`), the CLI's own only the 30 s of clock skew before `TOKEN_EXPIRED`
(`apps/cli/src/auth/jwt.ts`). The CLI keeps the token cache files (their format unchanged) and
their lock, the loopback login and every message. The CLI reaches an engine of the Camunda 7 REST
API through c7-core, a job's root cause included (`causeOf`, over engine-core's `RootCauses`), and
a cluster through c8-core's `C8Runtime`, in its c8 layers alone, which import c8-core and
engine-core by their main entries (`cli-c8-cores-only-in-c8-layers`,
`cli-c8-cores-by-their-main-entries`, `engine-core-consumers`):
`apps/cli/src/api/camunda8-rest` is c8-core's transport port over `createClient` and `send` (every
request a read, JSON read losslessly, an RFC 9457 problem's title and detail copied for c8-core),
`apps/cli/src/engines/camunda8/adapter.ts` builds the runtime, one call of c8-core for the run, and
the commands reach it through `ClusterPort` (`apps/cli/src/engine-port/cluster-port.ts`). A
cluster's `pulse status` and `pulse inspect` are c8-core's `ClusterStatus` and `ClusterInspection`,
the MCP server's builders, and its `pulse wait` is c8-core's `InstanceWatch`, over the runtime's own
reads (no floor), and `--dry-run` runs them over a transport that sends nothing
(`apps/cli/src/api/camunda8-rest/planned.ts`); a workflow command that serves a cluster brings its
action there (`onCluster`, `apps/cli/src/cli/workflow/cluster-run.ts`). c8-core decides the kind of
a failure; the CLI keeps the code its wire gave it and makes c8-core's own cases CONFIG
(`apps/cli/src/api/camunda8-rest/failures.ts`). What the CLI serves of each dialect's profile is
`apps/cli/src/config/surface.ts`, as the MCP server's `surfaceOf`.

## Budgets

The CLI's blocks in the root `eslint.config.mjs`, which also hold the packages it may bundle, are
stricter than the global ones and only tighten (their numbers in the development guide's
[Quality gates](../../docs/cli/development.md#quality-gates)). A test that outgrows its 400 lines
splits along its describes into a sibling file, its shared helpers go to `apps/cli/test/support/`,
and split files never import each other. An engine suite keeps one container topology per file and
registers its tests from modules beside it.

## The project file schema

The format of `.pulse.json` and of the user's config file is Pulse's profile format,
`@miragon/pulse-profile`: its parser, its JSON Schema (`schema/pulse.schema.json` in the package,
the `$schema` URL on unpkg) and its shared fixtures. The config layer is thin over it:
`apps/cli/src/config/profile-file.ts` reads a file under the credential policy of where it comes
from (`env-or-literal` for the user's config file, `none` for a project file, so a project file
names neither a secret nor a variable and no resolver reads a variable a repository chose; read
under `none`, its profiles keep no key of either) and maps the verdicts onto the config types; a
refused profile stays in the file as it stands (an edit keeps it, but never writes back a name or
a key the file holds twice, `settledTwice`) and fails only the command that uses it, worded by
`apps/cli/src/config/profile-problems.ts` with the CLI's way out (a `pulse config` command, a
flag, a `PULSE_CLI_*` variable). `apps/cli/src/config/profile-fixtures.test.ts` runs every
fixture of `@miragon/pulse-profile/testing` through both readers and resolves each profile the
format takes. A change to what a profile may hold changes the package, its schema and a fixture
in the same commit; the CLI and the runtime view's host kit, which Pulse for VS Code and Pulse for
Orca read their project files through (and Pulse for VS Code the user's config file), follow in
theirs. Where the user's config file lives (`configFilePath` in `apps/cli/src/config/file.ts`) is
the profile format's case table `CLI_CONFIG_LOCATIONS` (its README), which
`apps/cli/src/config/file.test.ts` runs as the host kit does: both readers follow a change to it in
the same commit. The lookup fails (CONFIG)
at a directory that holds the project file only under its former name (`FORMER_PROJECT_FILE` in
`apps/cli/src/config/project.ts`, the one place of its code that names it) with a hint to rename it,
so a command never runs with the user's own default where the repository meant its profiles.

## The catalog

Regenerate with `pnpm --fail-if-no-match --filter @miragon/pulse-cli catalog`; the package has
no `generate` script, so turbo's cached `generate` task never replays a stale catalog. Never edit
`apps/cli/src/generated/` by hand: change the spec patches
(`packages/connectors/c7/c7-core/spec/patches.json`) or the generator. The generator reads the
patched spec and the route table c7-core's `generate` writes as files, never as an import: a
patch or an effect (the rule of `packages/connectors/c7/c7-core/scripts/effects.ts`) changes
there, then c7-core's `generate` (`pnpm build` runs it) and `catalog` run in that order.

## Licences

The npm package, the image (in `/usr/share/doc/pulse-cli`), the Homebrew formula and the `.tar.xz`
archives of the macOS and Linux executables ship `apps/cli/LICENSE` and
`apps/cli/THIRD_PARTY_LICENSES.txt` (owner decision 2026-11-12): the works of others the two
bundles hold, each with its licence and notice files as it ships them. Like the catalog,
the file is generated, checked in and never edited by hand:
`pnpm --fail-if-no-match --filter @miragon/pulse-cli third-party-licenses` writes it from the module
graphs tsdown builds of both bundles' configs without writing a file (`apps/cli/scripts/licenses/`),
listed by the repository's licence list (`scripts/third-party-licenses.mjs`, the root
`AGENTS.md`, Contracts), and `apps/cli/scripts/third-party-licenses.test.ts` fails
while it misses a bundled work, lists one no bundle holds or differs otherwise (a
version, a text), so a bump of commander or tsdown (rolldown) regenerates it in its
pull request. Every module is a package's under node_modules,
a virtual module of the bundler or a file of this repository, Miragon's under MIT like each of
Pulse's packages in a bundle; anything else fails the generator, and so does a work without a
licence file or one that keeps its licence texts in a folder. A package that names its licence
but ships no file of it gets a copy of the text in a folder of the CLI, which `licenceFiles` of
`CLI_LAYOUT` names with its version and where the copy comes from; the test fails on a copy no
bundled version reads, so a bump to a release that ships its own file drops the copy. A module of the CLI that carries
another work's text names that work in `CLI_LAYOUT` of `apps/cli/scripts/licenses/bundles.ts`,
as a new virtual module does: the catalog carries the Operaton spec's descriptions (Apache-2.0,
its `LICENSE` and `NOTICE` in `packages/connectors/c7/c7-core/spec/`), and the file says that
Miragon changed them (section 4(b)). The test fails on a module of the bundles that carries a
whole text of that spec and does not name it; another work's text is review knowledge. The
archives also hold `NODE_LICENSE`, the licence of the Node.js an executable embeds: `build:exe`
keeps the `LICENSE` of the node that runs it as `apps/cli/build/node-license/<executable>`, and
`apps/cli/scripts/pack-binary.sh` (which `ci.yml` runs as the release does) packs it. The image
keeps the base image's `/nodejs/LICENSE`, which `ci.yml`'s image job checks. The licence fields
(npm, the image label, the formula) name the CLI's own, MIT.

The raw executables a release attaches beside the archives, the Windows one included, get the
same three files as release assets of their own (owner decision 2026-11-12): `pulse-cli-LICENSE`,
`pulse-cli-THIRD_PARTY_LICENSES.txt` and `pulse-cli-NODE_LICENSE`. `publish-cli.yml`'s licences
job writes them with `apps/cli/scripts/release-licenses.sh` from each target's kept `LICENSE`
(an artifact of each binary job), and the assets job lists them in `pulse-cli-SHA256SUMS`,
attests and uploads them like every asset. The release attaches one Node.js licence, which the
four share: each target takes the newest Node.js 24 when it builds, and the script fails while
their texts differ (carriage returns aside: the Windows build of Node.js ships its `LICENSE` with
CRLF line ends), naming the executables of each text. It compares texts, not versions: patch
releases of Node.js mostly share one text. `ci.yml`'s "CLI binary" legs check that each keeps one,
the Windows one included. `apps/cli/scripts/release-licenses.test.ts` runs the script, also with
planted licences that differ, miss or belong to no executable, and holds `publish-cli.yml` to the
way of the licences from the binary jobs through the script to the upload, its count and its
upload glob, each link with a planted break.

## Standalone executables

Four, one per target of `ASSET_NAMES` in `apps/cli/scripts/exe/sea.ts`, none for an Intel Mac
(owner decision 2026-12-09): Node.js supports single executable applications on macOS arm64 only,
and 0.38.0's Intel Mac executable stopped in dyld before it answered. `build:exe` refuses an Intel
Mac at once, naming the npm package and the image (`apps/cli/scripts/build-exe.test.ts`), the
Homebrew formula asks for arm64 on macOS (`apps/cli/scripts/homebrew-formula.test.ts`), and
`pnpm lint:github` fails an Intel Mac runner in a CLI binary matrix
(`scripts/check-github-config-cli-binaries.mjs`).

## Tests

- While you iterate, `pnpm test:one apps/cli/src/<name>.test.ts`, then
  `pnpm exec turbo run typecheck test lint --filter=@miragon/pulse-cli`. Unit and fast-check
  property tests drive the CLI through `fakeRuntime`, an in-memory runtime; only the tests of
  `apps/cli/src/bin/` and the goldens touch the real system.
- Every CLI line of a `sh` block in `apps/cli/README.md` and `docs/cli/` runs against a fake engine
  (`DOC_PAGES`): a documented command line that fails is a failing test. Write such blocks without a
  `$` prompt, and put transcripts with output into `text` blocks.
- The goldens change only through the CLI's `golden:update`, never by hand (the root's
  Contracts); what they pin and how they run: the development guide's
  [Quality gates](../../docs/cli/development.md#quality-gates).
- `apps/cli/src/http/transport-cases.test.ts` runs every case of the transport's
  `TRANSPORT_CASES` the CLI can express through its wiring (the variables, the provider, the
  client, the generated command) against the package's loopback engine, and names the cases it
  leaves out and why; `apps/cli/src/api/camunda8-rest/transport-cases.test.ts` runs the reads among
  them through a cluster's transport.
- The engine suites (`test:engines`), the coverage floors and the mutation testing of what the CLI
  bundles: the development guide's [Quality gates](../../docs/cli/development.md#quality-gates).

## The command and its second name

The command is `pulse`: usage, help, the guide, `describe`, the next steps and the hints print it,
and the docs and the skill say it. `CLI_NAME` (`apps/cli/src/util.ts`) names the program for
commander, the examples and the usage lines; the guide, the next steps and the hints spell `pulse`
in their text, and the product-name test keeps them free of the second name. `pulse-cli` is a
second `bin` of the same bundle, so scripts that call it work, and `npx @miragon/pulse-cli` runs
the bin named like the package. Names that are no command keep their spelling: the npm package,
`PULSE_CLI_*`, the config directory, the image, the release assets, the bundle file, the
Homebrew formula, the plugin and its skill, and the worker id and deployment name and source the
engine stores.
`apps/cli/src/bin/bin-names.test.ts` holds the two bins to one entry,
`apps/cli/src/product-name.test.ts` the shipped text to `pulse` outside its named exceptions, and
the docs tests key on `CLI_NAME` and fail on a code block that runs `pulse-cli`, which they would
skip.

## Shell completion

`@bomb.sh/tab` reads the program as `createProgram` builds it for the run
(`apps/cli/src/cli/completion.ts`): `pulse completion <shell>` prints the script of a shell for
`pulse`, and the script asks the hidden `pulse complete -- <words>`, whose words name the group to
register as a run's do (`addressedCommand`). tab takes the word after an option it does not know
for its value, `--profile=dev` among them, so `completionWords` detaches a global option's value
before tab reads the words. Both read no engine and name both dialects. tab lists
a command's `description()`, so `useSummaryAsDescription` makes that its summary, or the first
clause of its description where it has none (the commands of `config` and `auth`), while the help
keeps the full text, and an option with a fixed set of values carries them through
`offerValues` (`apps/cli/src/cli/help.ts`), never commander's `.choices()`, which would refuse a
value before the CLI's own USAGE error and list the values twice in the help.
`apps/cli/src/cli/completion.test.ts` holds what it completes. tab ends every answer with "no
file completion", so a path after `deploy`, `--config` or `@` is typed, as `docs/cli/` says.

## Docs move with the code

A change to a command, an option, an output or an error changes, in the same commit, the guide
and help texts in `apps/cli/src/docs/`, the page in `docs/cli/` and, where it applies, the skill
in `apps/cli/skills/pulse-cli/SKILL.md`. The topics of `pulse guide <topic>` are pages
of `docs/cli/`, bundled as text (`GUIDE_TOPICS`): such a page is read by agents offline too.
Commits are conventional, with the scope `cli`: release-please writes the notes from their titles.
