# @miragon/pulse-profile

[![npm](https://img.shields.io/npm/v/@miragon/pulse-profile?style=flat-square)](https://www.npmjs.com/package/@miragon/pulse-profile)
[![CI](https://img.shields.io/github/actions/workflow/status/Miragon/pulse/ci.yml?style=flat-square&label=ci)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-miragon.github.io%2Fpulse-335DE5?style=flat-square)](https://miragon.github.io/pulse/)

One profile format for the engines Pulse reaches: the file a repository shares with its team, the
config file of the [Pulse CLI](https://www.npmjs.com/package/@miragon/pulse-cli), the project files
Pulse for VS Code and Pulse for Orca find in a workspace and the profiles of a Pulse MCP server.
This package holds the format: a parser that takes the text of a profile file and returns a verdict
per profile as data, the JSON Schema for your editor, and the shared fixtures every reader tests
against. So a profile means the same in every Pulse client, and each refuses the same mistakes.

## What it is not

No runtime dependency, no file system, no environment: it imports only its own modules and parses
the text it is handed. Finding and reading the file, resolving a secret from its variable, saying
what follows from a verdict (a failed command, a problem in the editor, a boot warning) and every
way out (a flag, a variable, a command) stay with the reader. A verdict carries a code and the key
it is about, never a value of the file: a value may be a credential pasted into the wrong place.

## Install

```sh
npm install @miragon/pulse-profile
```

## The format

```json
{
  "$schema": "https://unpkg.com/@miragon/pulse-profile/schema/pulse.schema.json",
  "defaultProfile": "local",
  "profiles": {
    "local": { "url": "http://localhost:8080/engine-rest", "flavor": "cibseven" },
    "staging": {
      "url": "https://staging.example.com/engine-rest",
      "environment": "staging",
      "readOnly": true,
      "auth": { "type": "basic", "username": "ci" }
    }
  }
}
```

A profile's name is how you select it, and on an MCP server the engine id. Its keys: `url` (the
REST API root), `cockpitUrl` (the engine's web app, for links), `engine` (a named process engine),
`flavor` (`camunda7`, `cibseven` or `operaton` for the Camunda 7 REST API, `camunda8` for a Camunda 8
cluster, each mapped to the API dialect it speaks in `FLAVORS`), `environment`, `auth`, `output`,
`timeout`, `headers` and `readOnly`. `auth.type` is `none`, `basic`, `bearer`, `oauth` (a person's
login), `clientCredentials` (the client's own token from `tokenEndpoint`, which it needs) or
`passthrough` (an MCP server forwards its caller's token). Each dialect takes its own auth types
(`DIALECT_AUTH_TYPES`): client credentials and an OAuth login on every flavor, `passthrough`
only on the Camunda 7 flavors. A reader still decides which dialects it serves (`refusalsOn`).

`"readOnly": true` refuses every write through a profile, and `false` allows them. Left out, the
dialect decides (`DIALECT_READ_ONLY`): a Camunda 7 profile writes, and a `camunda8` profile reads
only until it says `"readOnly": false`, so a new release never turns a cluster writable. The MCP
server, the CLI and the editors decide by `isReadOnly(profile)`, never by `readOnly === true`.
A reader may ask more before a write: the MCP server writes to a cluster only with OAuth of its
own, the editors write beyond this machine only with a person's Basic login or sign-in, and the
CLI writes to no cluster.

Where a file comes from decides what it may hold of credentials, the `credentials` policy you
parse it under:

| Policy           | The file                                   | A secret itself | The variable that holds it            |
| ---------------- | ------------------------------------------ | --------------- | ------------------------------------- |
| `none`           | a file others share, such as `.pulse.json` | refused         | refused                               |
| `env`            | the profiles of an MCP server              | refused         | only one that starts `ENGINE_SECRET_` |
| `env-or-literal` | your own config file of the CLI            | allowed         | allowed                               |

Only text that gives no profiles fails the file: invalid JSON (with its line and column), a root
or a `profiles` that is no object, a root key twice. Anything else refuses the one profile it
concerns (an unknown key, a value of the wrong shape, a key or a name twice, a header name twice
in any spelling, a URL with credentials, a credential the policy refuses), and what is off at the
root besides the profiles is a note: the file still loads. The parser reads the keys in the order
of the text, so a name of digits keeps its place and a second `"readOnly": false` never wins
silently.

## The API in brief

```ts
import { describeProblem, parseProfileFile, refusalsOn, type Surface } from "@miragon/pulse-profile"

const SERVES: Surface = {
  dialects: ["c7"],
  authTypes: ["none", "basic", "bearer"],
  urlRequired: true,
  defaultEngineOnly: true,
  refusedKeys: ["headers"],
}

const file = parseProfileFile(text, { credentials: "none" })
for (const verdict of file.profiles) {
  const problems = verdict.profile ? refusalsOn(verdict.profile, SERVES) : verdict.problems
  for (const problem of problems) console.warn(verdict.name, describeProblem(problem))
}
```

- **Parser:** `parseProfileFile(text, { credentials })` returns a `ProfileFile`: `problem` when
  the file gives no profiles, `notes`, `defaultProfile` and a `ProfileVerdict` per profile (its
  name, its position, its `problems` and, without problems, the checked `profile`).
  `defaultProfileOf(file)` is the profile to use when none is named: `defaultProfile`, else the
  only profile; a `defaultProfile` that is off never falls back.
- **Readers:** `Surface` states what a reader serves; `refusalsOn(profile, surface)` lists what it
  cannot (a dialect, an auth type, a missing `url`, a named process engine, a key such as
  `headers`), so a key is applied or refuses the profile, never ignored. `dialectOf` and
  `authTypeOf` give what a profile uses, `flavorsOf` the flavors of a dialect, `isReadOnly`
  whether it refuses every write.
- **Rules a reader applies elsewhere too:** `urlProblem`, `normalizeUrl` and
  `normalizeCockpitUrl` for a URL from a flag or a variable, `tokenEndpointUrlProblem` for the
  token endpoint of the client credentials grant (a query, but no credentials and no fragment),
  `isLoopbackHost` with `LOOPBACK_HOSTS` (`localhost`, `127.0.0.1`, `[::1]`: Pulse's one loopback
  definition) and `credentialsInClearText` (a credential over plain http beyond them),
  `reachesThisMachine` (wider: also every name under `localhost`, all of 127.0.0.0/8, `0.0.0.0`
  and `[::]`, for a guard that refuses what a remote party names on this machine, never for trust),
  `isHeaderName`, `isHeaderValue`, `isSecretHeader` (a name with auth, cookie, credential, jwt, key,
  passwd, password, secret, session or token: refused in a shared file, masked by every reader), the
  value rules `isUsername`, `isEngineName`,
  `isTimeout`, `isScopeList` and `isRedirectPort` (for a value a flag or a variable sets instead),
  `isConventionalVariable` (a variable name a message may show), `jsonErrorPosition`.
- **Writer:** `profileFileText(root)` is the text of a file as every Pulse surface writes it:
  `$schema`, `defaultProfile` and `profiles` first, the keys the format does not know after them,
  indented by two spaces, with a final newline. `repeatedKey(text)` is a key that an object of the
  file lists twice at any depth, which a rewrite would drop: the parser looks only at the root, the
  profiles, their auth and their headers.
- **Wording:** `describeProblem(problem)` is one English sentence that names the key and never a
  value, a variable or a profile name; put your context in front and your way out behind.

## JSON Schema

`@miragon/pulse-profile/schema/pulse.schema.json`, also at the URL of `$schema` above. It is never
stricter than the parser: what the parser takes silently under any policy, the schema takes too.
What JSON Schema cannot see (where the file comes from, a key twice, a URL's details, a default
that names no profile) only the parser refuses.

## Testing helpers

`@miragon/pulse-profile/testing` exports `PROFILE_FIXTURES`, one fixture per accepted and refused
case with its verdict under every policy, whether the schema takes it and, where a case pins it,
whether each profile reads only (`readOnly`), and `outcomeOf`, the form a reader's test compares a
`ProfileFile` in. A reader runs the fixtures through its own path
and keeps what it makes of each verdict next to its tests.

`CLI_CONFIG_LOCATIONS` holds where the CLI's user config lives: per case the environment
(`PULSE_CLI_CONFIG`, `XDG_CONFIG_HOME`, `APPDATA`), the home folder and the platform in, the path
and whether `PULSE_CLI_CONFIG` named it out. Finding the file needs `node:path`, which this package
never imports, so the rule stays with each reader (the CLI's config layer, the editor hosts' host
kit), and each runs the table in its tests.

## Mutation testing

The rules are mutation-tested every night in the repository (StrykerJS over `src` without the
tests, `index.ts` and the testing helpers, against the package's own tests; owner decision
2026-11-07): the parser, the URL, header and credential rules, the secret variable prefix, what a
reader cannot serve and the sentences of `describeProblem`, which the package's tests pin word for
word. They decide which secrets, variables and URLs the CLI, the editor hosts and the MCP server
accept, so a surviving mutant is a wrong rule in all three. StrykerJS mutates nothing under an
`as`, so the `as const` tables of `types.ts` (the keys, auth types, flavors and problem codes) are
held by the tests alone. Locally:
`pnpm --fail-if-no-match --filter @miragon/pulse-profile exec stryker run`.

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture.

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
