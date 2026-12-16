/**
 * What the tests of the CLI's Camunda 8 suite (camunda8.it.test.ts) share: the cluster, the CLI
 * bound to the suite's config file, and the sign-ins of the leg as an operator writes them, a
 * `camunda8` profile each whose secret a variable holds: none, Basic with the reader's password,
 * the reader's client credentials, and with OIDC also a bearer token from elsewhere, one Keycloak
 * issued the reader (decision 19 of #841: the CLI takes one on a cluster), and the person's
 * `pulse auth login` (camunda8/person.ts), whose profile names Keycloak's endpoints and no issuer.
 */

import type { Cli, CliResult, StartCli } from "../support/cli.js"
import { claimsOf, signatureOf } from "../support/jwt.js"
import type { SecretLedger } from "../support/secrets.js"
import type { C8Leg, C8Person, RunningC8Cluster } from "./cluster.js"
import type { Tripwire } from "./tripwire.js"

/** A run may wait for a token, then reads a status of some 20 requests: generous on a busy host. */
export const RUN_TIMEOUT_MS = 90_000
/** The variables that hold the reader's secret and its bearer token. */
const SECRET_VARIABLE = "C8_READER_SECRET"
const TOKEN_VARIABLE = "C8_READER_TOKEN"
/** The profile of the person's login. */
export const PERSON_PROFILE = "cluster-person"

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
  return security === "oidc" ? ["cluster", "cluster-bearer", PERSON_PROFILE] : ["cluster"]
}

/**
 * The stored auth of the person's profile: Keycloak's endpoints at the mapped port, no issuer (an
 * http one beyond loopback the CLI refuses, and the mapped one discovery would not confirm) and no
 * audience (the client's mapper adds it).
 */
export function personAuthOf(person: C8Person): Readonly<Record<string, string>> {
  const { authorizationEndpoint, tokenEndpoint, clientId } = person
  return { type: "oauth", authorizationEndpoint, tokenEndpoint, clientId }
}

/** The person of an OIDC leg's cluster, which every such cluster has. */
export function personOf(cluster: RunningC8Cluster): C8Person {
  if (cluster.person === undefined) throw new Error("the OIDC leg's cluster has no person")
  return cluster.person
}

/** The profile `cluster` with its secret, the leg's first sign-in, and with OIDC the others. */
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
  const person = personOf(cluster)
  return {
    profiles: {
      cluster: { ...profile, auth: { ...client, clientSecretEnv: SECRET_VARIABLE } },
      "cluster-bearer": { ...profile, auth: { type: "bearer", tokenEnv: TOKEN_VARIABLE } },
      [PERSON_PROFILE]: { ...profile, auth: personAuthOf(person) },
    },
    env: { [SECRET_VARIABLE]: reader.clientSecret, [TOKEN_VARIABLE]: token },
    logins: [
      loginOf("clientCredentials"),
      {
        profile: "cluster-bearer",
        auth: "bearer",
        user: { user: `service-account-${clientId}`, subject: claimsOf(token).sub ?? null },
      },
      { profile: PERSON_PROFILE, auth: "oauth", user: { user: person.username } },
    ],
    secrets: [reader.clientSecret, token, signatureOf(token), person.password],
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
  /** Starts the built CLI like `cli` without waiting, for a login whose browser step a test plays. */
  readonly start: StartCli
  /** The suite's temporary directory, the CLI's config home (its token caches). */
  readonly workdir: string
  /** The suite's config file. */
  readonly configFile: string
  /** Every secret the suite has seen, the tokens the CLI cached included; `cli` checks each run. */
  readonly ledger: SecretLedger
}

/** The ones of `secrets` that stdout or stderr of `result` shows: none on a sound run. */
export function secretsShownIn(result: CliResult, secrets: readonly string[]): string[] {
  return secrets.filter(
    (secret) => secret !== "" && (result.stdout.includes(secret) || result.stderr.includes(secret)),
  )
}
