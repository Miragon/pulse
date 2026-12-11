/**
 * The shared fixtures of @miragon/pulse-profile through the CLI's own path: each file as the
 * user's config file (`parseConfigFile`, policy env-or-literal) and as a project file
 * (`parseProjectFile`, policy none). The CLI fails the file exactly when the format gives no
 * profiles, refuses each profile the format refuses with the format's problems (and a usable one
 * only for what it cannot serve of its dialect: the MCP server's passthrough, a cluster's process
 * engine), fails a command that uses a refused profile with the format's sentence, and resolves
 * every other profile, a Camunda 8 cluster's among them, its credentials completed from the
 * environment, but one whose token endpoint it would not send a client secret to (no https URL
 * beyond loopback, credentials or a fragment in it), which the format leaves to the reader. Where
 * a fixture pins whether a profile reads only, the run and `config list` read it so.
 */

import { describeProblem, PROFILE_NAME } from "@miragon/pulse-profile"
import {
  type FixtureOutcome,
  PROFILE_FIXTURES,
  type ProfileFixture,
  problemLabel,
} from "@miragon/pulse-profile/testing"
import { describe, expect, it } from "vitest"
import { PulseCliError } from "../errors.js"
import { parseConfigFile } from "./file.js"
import { mergeProject, parseProjectFile } from "./project.js"
import { resolveConfig, selectProfile } from "./resolve.js"
import { listProfiles } from "./show.js"
import {
  type ConfigFile,
  ENV,
  FLAVORS,
  type LoadedConfig,
  type Profile,
  type ProfileAuth,
  type ResolvedConfig,
} from "./types.js"

const PATH = "/repo/.pulse.json"

const READERS = [
  ["config file", "env-or-literal", (text: string) => parseConfigFile(text, PATH)],
  ["project file", "none", (text: string) => parseProjectFile(text, PATH)],
] as const

function loaded(kind: string, file: ConfigFile): LoadedConfig | undefined {
  if (kind === "config file") return file
  return mergeProject(undefined, { source: { path: PATH, directory: "/repo" }, file })
}

function failure(action: () => unknown): PulseCliError | undefined {
  try {
    action()
  } catch (error) {
    if (error instanceof PulseCliError) return error
    throw error
  }
  return undefined
}

/** The refused profiles as labels, the unnamed ones (never shown) by position. */
function refusedLabels(file: ConfigFile) {
  return Object.keys(file.profiles).flatMap((key, index) => {
    const problems = file.refused?.[key]
    if (problems === undefined) return []
    const where = PROFILE_NAME.test(key) ? { name: key } : { index }
    return [{ ...where, problems: problems.map(problemLabel) }]
  })
}

/** The auth types the CLI signs in with: a login on Camunda 7 alone, client credentials on both. */
const ENGINE_AUTH_TYPES: readonly unknown[] = [
  "none",
  "basic",
  "oauth",
  "bearer",
  "clientCredentials",
]
const CLUSTER_AUTH_TYPES: readonly unknown[] = ["none", "basic", "bearer", "clientCredentials"]

/**
 * What the CLI refuses of a profile the format takes, whose dialect it speaks whatever its flavor
 * (FLAVORS holds them all): an auth type it lacks on that dialect, a process engine of a cluster.
 */
function cliRefusals(profile: Profile | undefined): string[] {
  const flavor = profile?.flavor ?? "camunda7"
  expect(FLAVORS).toContain(flavor)
  const types = flavor === "camunda8" ? CLUSTER_AUTH_TYPES : ENGINE_AUTH_TYPES
  return [
    ...(types.includes(profile?.auth?.type ?? "none") ? [] : ["auth-type-not-served auth.type"]),
    ...engineRefusals(flavor, profile?.engine),
  ]
}

/** A cluster names no process engine but `default`. */
function engineRefusals(flavor: string, engine: string | undefined): string[] {
  const named = engine !== undefined && engine !== "default"
  return flavor === "camunda8" && named ? ["process-engine-not-served engine"] : []
}

/** What the fixture's outcome refuses, plus what the CLI refuses of a usable profile. */
function expectedLabels(outcome: FixtureOutcome, file: ConfigFile) {
  return (outcome.profiles ?? []).flatMap(({ name, index, problems }) => {
    const labels = problems ?? (name === undefined ? [] : cliRefusals(file.profiles[name]))
    if (labels.length === 0) return []
    return [{ ...(name === undefined ? { index } : { name }), problems: labels }]
  })
}

/** The values Basic auth leaves to PULSE_CLI_USERNAME and PULSE_CLI_PASSWORD. */
function basicFallbacksOf(auth: ProfileAuth): Record<string, string> {
  const basic = auth.type === "basic" || (auth.type === undefined && auth.username !== undefined)
  if (!basic) return {}
  const password = auth.password ?? auth.passwordEnv
  return {
    ...(auth.username === undefined ? { [ENV.username]: "demo" } : {}),
    ...(password === undefined ? { [ENV.password]: "s3cret" } : {}),
  }
}

/** The values client credentials leave to PULSE_CLI_OAUTH_CLIENT_ID and _CLIENT_SECRET. */
function clientFallbacksOf(auth: ProfileAuth): Record<string, string> {
  if (auth.type !== "clientCredentials") return {}
  const secret = auth.clientSecret ?? auth.clientSecretEnv
  return {
    ...(auth.clientId === undefined ? { [ENV.oauthClientId]: "pulse" } : {}),
    ...(secret === undefined ? { [ENV.oauthClientSecret]: "s3cret" } : {}),
  }
}

/** The values Basic auth, a bearer token and client credentials leave to the environment. */
function fallbacksOf(auth: ProfileAuth): Record<string, string> {
  const token = auth.token ?? auth.tokenEnv
  return {
    ...basicFallbacksOf(auth),
    ...clientFallbacksOf(auth),
    ...(auth.type === "bearer" && token === undefined ? { [ENV.token]: "t0k3n" } : {}),
  }
}

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"]

/** Whether the CLI sends a client secret to `url`: https or loopback, no user, no fragment. */
function takesSecret(url: string): boolean {
  const { protocol, hostname, username, hash } = new URL(url)
  const secure = protocol === "https:" || (protocol === "http:" && LOOPBACK.includes(hostname))
  return secure && username === "" && hash === "" && !url.endsWith("#")
}

/** A token endpoint of client credentials the CLI sends no client secret to. */
function refusedEndpoint(profile: Profile | undefined): boolean {
  const auth = profile?.auth
  const url = auth?.type === "clientCredentials" ? auth.tokenEndpoint?.trim() : undefined
  return url !== undefined && !(URL.canParse(url) && takesSecret(url))
}

/** An environment that completes the credentials of `profile`: the variables it names, too. */
function environmentOf(profile: Profile | undefined): Readonly<Record<string, string>> {
  const auth = profile?.auth ?? {}
  const named = [auth.passwordEnv, auth.tokenEnv, auth.clientSecretEnv].filter(
    (variable) => typeof variable === "string",
  )
  return {
    ...Object.fromEntries(named.map((variable) => [variable, "s3cret"])),
    ...fallbacksOf(auth),
  }
}

function checkUse(fixture: ProfileFixture, kind: string, file: ConfigFile) {
  const config = loaded(kind, file)
  for (const name of Object.keys(file.profiles).filter((key) => PROFILE_NAME.test(key))) {
    const problems = file.refused?.[name]
    const env = environmentOf(file.profiles[name])
    let resolved: ResolvedConfig | undefined
    const error = failure(() => (resolved = resolveConfig({ profile: name }, env, config)))
    if (problems !== undefined) {
      expect(error?.message, `${fixture.name}: ${name}`).toContain(
        `cannot be used: ${describeProblem(problems[0]!)}`,
      )
      continue
    }
    if (refusedEndpoint(file.profiles[name])) {
      expect(error?.message, `${fixture.name}: ${name}`).toMatch(/OAuth token endpoint/)
      continue
    }
    expect(error?.message, `${fixture.name}: ${name}`).toBeUndefined()
    expect(selectProfile({ profile: name }, env, config).name).toBe(name)
    checkReadOnly(fixture, name, resolved, config)
  }
}

/** Whether the run and `config list` read `name` as a profile that reads only, as `fixture` pins. */
function checkReadOnly(
  fixture: ProfileFixture,
  name: string,
  resolved: ResolvedConfig | undefined,
  config: LoadedConfig | undefined,
) {
  const pinned = fixture.readOnly[name]
  if (pinned === undefined) return
  const listed = listProfiles(config).find((summary) => summary.name === name)
  expect([resolved?.readOnly, listed?.readOnly], `${fixture.name}: ${name}`).toEqual([
    pinned,
    pinned,
  ])
}

describe("the shared profile fixtures through the CLI", () => {
  it("are there", () => {
    expect(PROFILE_FIXTURES.length).toBeGreaterThan(50)
  })

  describe.each(READERS)("as the %s (%s)", (kind, policy, parse) => {
    it.each(PROFILE_FIXTURES.map((fixture) => [fixture.name, fixture] as const))(
      "%s",
      (_name, fixture) => {
        const outcome = fixture.outcomes[policy]
        if (outcome.problem !== undefined) {
          const error = failure(() => parse(fixture.text))
          expect(error?.code).toBe("CONFIG")
          expect(error?.message).toMatch(new RegExp(`^Invalid ${kind} ${PATH}: `))
          return
        }
        const file = parse(fixture.text)
        expect(refusedLabels(file)).toEqual(expectedLabels(outcome, file))
        expect(file.notes?.map(problemLabel)).toEqual(outcome.notes)
        checkUse(fixture, kind, file)
      },
    )
  })
})
