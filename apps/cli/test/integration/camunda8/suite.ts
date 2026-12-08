/**
 * What the tests of the CLI's Camunda 8 suite (camunda8.it.test.ts) share: the cluster, the CLI
 * bound to the suite's config file, and the sign-ins of the leg as an operator writes them, a
 * `camunda8` profile each whose secret a variable holds: none, Basic with the reader's password,
 * the reader's client credentials, and with OIDC also a bearer token from elsewhere, one Keycloak
 * issued the reader (decision 19 of #841: the CLI takes one on a cluster).
 */

import type { Cli, CliResult } from "../support/cli.js"
import { claimsOf, signatureOf } from "../support/jwt.js"
import type { C8Leg, RunningC8Cluster } from "./cluster.js"
import type { Tripwire } from "./tripwire.js"

/** A run may wait for a token, then reads a status of some 20 requests: generous on a busy host. */
export const RUN_TIMEOUT_MS = 90_000
/** The variables that hold the reader's secret and its bearer token. */
const SECRET_VARIABLE = "C8_READER_SECRET"
const TOKEN_VARIABLE = "C8_READER_TOKEN"

/** A sign-in of the CLI: the profile a run selects, and what `pulse ping` says of it. */
export interface CliLogin {
  readonly profile: string
  /** The auth type `pulse ping` prints. */
  readonly auth: string
  /** What `pulse ping` prints beside it of the signed-in user: nothing for none and a client. */
  readonly user: Readonly<Record<string, unknown>>
}

/** The config file's profiles, the variables that hold their secrets, and the sign-ins. */
export interface CliLogins {
  readonly profiles: Readonly<Record<string, object>>
  readonly env: Readonly<Record<string, string>>
  readonly logins: readonly CliLogin[]
  /** What no output may show: the password, the client's secret, the token. */
  readonly secrets: readonly string[]
}

function loginOf(auth: string, user: Readonly<Record<string, unknown>> = {}): CliLogin {
  return { profile: "cluster", auth, user }
}

/** The profiles a leg of `security` signs in by, known before its cluster starts. */
export function signInProfilesOf(security: string): readonly string[] {
  return security === "oidc" ? ["cluster", "cluster-bearer"] : ["cluster"]
}

/** The profile `cluster` with its secret, the leg's first sign-in, and with OIDC the bearer one. */
function signInsOf(cluster: RunningC8Cluster, token: string): CliLogins {
  const profile = { url: cluster.url, flavor: "camunda8" }
  const { reader } = cluster
  if (reader.type === "none") {
    return { profiles: { cluster: profile }, env: {}, logins: [loginOf("none")], secrets: [] }
  }
  if (reader.type === "basic") {
    const auth = { type: "basic", username: reader.username, passwordEnv: SECRET_VARIABLE }
    return {
      profiles: { cluster: { ...profile, auth } },
      env: { [SECRET_VARIABLE]: reader.password },
      logins: [loginOf("basic", { user: reader.username })],
      secrets: [reader.password],
    }
  }
  const { tokenEndpoint, clientId, audience } = reader
  const client = { type: "clientCredentials", tokenEndpoint, clientId, audience }
  return {
    profiles: {
      cluster: { ...profile, auth: { ...client, clientSecretEnv: SECRET_VARIABLE } },
      "cluster-bearer": { ...profile, auth: { type: "bearer", tokenEnv: TOKEN_VARIABLE } },
    },
    env: { [SECRET_VARIABLE]: reader.clientSecret, [TOKEN_VARIABLE]: token },
    logins: [
      loginOf("clientCredentials"),
      {
        profile: "cluster-bearer",
        auth: "bearer",
        user: { user: `service-account-${clientId}`, subject: claimsOf(token).sub ?? null },
      },
    ],
    secrets: [reader.clientSecret, token, signatureOf(token)],
  }
}

/**
 * The leg's sign-ins of the reader of `cluster`, `token` a bearer token Keycloak issued it, and the
 * profile `tripwire`: the first sign-in's at `tripwireUrl`, since a profile's credentials go to its
 * own url alone, so `--url` cannot move them there.
 */
export function cliLoginsOf(cluster: RunningC8Cluster, tripwireUrl: string, token = ""): CliLogins {
  const signIns = signInsOf(cluster, token)
  const tripwire = { ...signIns.profiles.cluster, url: tripwireUrl }
  return { ...signIns, profiles: { ...signIns.profiles, tripwire } }
}

/** The started suite, once its cluster runs and the world is exported. */
export interface ClusterSuite {
  readonly leg: C8Leg
  readonly cluster: RunningC8Cluster
  /** The tripwire in front of the cluster, which the profile `tripwire` names. */
  readonly tripwire: Tripwire
  /** The leg's sign-ins, one for each of its profiles (`signInProfilesOf`). */
  readonly logins: readonly CliLogin[]
  /** Before the world's seed started (ms since the epoch). */
  readonly since: number
  /** Runs the built CLI with the suite's config file; checks that no output shows a secret. */
  readonly cli: Cli
}

/** The ones of `secrets` that stdout or stderr of `result` shows: none on a sound run. */
export function secretsShownIn(result: CliResult, secrets: readonly string[]): string[] {
  return secrets.filter(
    (secret) => secret !== "" && (result.stdout.includes(secret) || result.stderr.includes(secret)),
  )
}
