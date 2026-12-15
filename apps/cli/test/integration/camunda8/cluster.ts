/**
 * The cluster of the CLI's Camunda 8 suite (camunda8.it.test.ts): `camunda/camunda` on H2, without
 * security, with Basic or with OIDC on Keycloak, in Testcontainers, on the stack every Camunda 8
 * suite of the repository starts: the C8 adapter's cluster-settings.json and keycloak-realm.json,
 * read as they stand, so a bump there moves this suite too. `PULSE_ENGINE_IMAGE` names the image (one
 * of the settings' images, the newest without one) and `PULSE_C8_SECURITY` the security (`none`
 * without one): a value of neither list fails, so a typo never runs another cluster. One login seeds
 * the world, an admin; the reader, with read grants only, is whom the CLI signs in as. With OIDC the
 * realm also has a person, alice, whom the cluster grants the reader's reads as a user: she signs in
 * with the authorization code and PKCE at the mapped Keycloak, whose login form names its frontend
 * (`KC_HOSTNAME`, the name the cluster checks a token's issuer by) instead.
 */

import { readFileSync } from "node:fs"
import {
  GenericContainer,
  Network,
  type StartedNetwork,
  type StartedTestContainer,
  Wait,
} from "testcontainers"
import type { C8SeedEngine } from "@miragon/pulse-c8-core/testing"
import { loopbackHostOf } from "../support/docker-host.js"

type Environment = Readonly<Record<string, string>>

interface ClusterSettings {
  readonly images: { readonly camunda: readonly string[]; readonly keycloak: string }
  readonly camunda: Environment
  readonly keycloak: Environment
  readonly storage: Readonly<Record<string, Environment>>
  readonly security: Readonly<Record<string, Environment>>
}

const SETTINGS = JSON.parse(
  readFileSync(
    new URL(
      "../../../../../packages/connectors/c8/c8-adapter/test/support/cluster-settings.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as ClusterSettings
const REALM_FILE = new URL(
  "../../../../../packages/connectors/c8/c8-adapter/test/support/keycloak-realm.json",
  import.meta.url,
)

const REST_PORT = 8080
const MONITORING_PORT = 9600
const KEYCLOAK_PORT = 8080
const STARTUP_TIMEOUT_MS = 240_000
const CREDENTIALS_READY_MS = 60_000
const REALM = "pulse"
const AUDIENCE = "camunda"
/** The suite's one storage: the cluster's exporter writes H2 at once (FLUSHINTERVAL PT0S). */
const STORAGE = "h2"

/** How a login signs in to the cluster: not at all, Basic, or a client of the realm. */
export type C8Login =
  | { readonly type: "none" }
  | { readonly type: "basic"; readonly username: string; readonly password: string }
  | {
      readonly type: "clientCredentials"
      readonly tokenEndpoint: string
      readonly clientId: string
      readonly clientSecret: string
      readonly audience: string
    }

/** The leg's cluster: its image and its security. */
export interface C8Leg {
  readonly image: string
  /** The cluster's version, as its topology names it: the image's tag. */
  readonly version: string
  readonly security: string
}

/**
 * A person of the realm, who signs in with the authorization code and PKCE: the endpoints of the
 * mapped Keycloak, the public client, the user and her password, and Keycloak's frontend origin,
 * which its login form posts to and the test cannot reach.
 */
export interface C8Person {
  readonly authorizationEndpoint: string
  readonly tokenEndpoint: string
  readonly clientId: string
  readonly username: string
  readonly password: string
  readonly frontend: string
}

/**
 * A started cluster: its REST root (`…/v2`), the login that seeds and the one the CLI reads as, and
 * with OIDC the person.
 */
export interface RunningC8Cluster {
  readonly url: string
  readonly seed: C8Login
  readonly reader: C8Login
  readonly person?: C8Person
  stop(): Promise<void>
}

/** The variable's value, `fallback` where it is unset or blank; a value `allowed` lacks fails. */
function choiceOf(variable: string, fallback: string, allowed: readonly string[]): string {
  const given = process.env[variable]?.trim() ?? ""
  const value = given === "" ? fallback : given
  if (!allowed.includes(value)) {
    throw new Error(`${variable} must be one of ${allowed.join(", ")}, not ${value}`)
  }
  return value
}

/** The leg `PULSE_ENGINE_IMAGE` and `PULSE_C8_SECURITY` name. */
export function c8Leg(): C8Leg {
  const images = SETTINGS.images.camunda
  const image = choiceOf("PULSE_ENGINE_IMAGE", images.at(-1) ?? "", images)
  const security = choiceOf("PULSE_C8_SECURITY", "none", Object.keys(SETTINGS.security))
  return { image, version: image.slice(image.indexOf(":") + 1), security }
}

function startKeycloak(network: StartedNetwork): Promise<StartedTestContainer> {
  return new GenericContainer(SETTINGS.images.keycloak)
    .withNetwork(network)
    .withNetworkAliases("keycloak")
    .withExposedPorts(KEYCLOAK_PORT)
    .withEnvironment(SETTINGS.keycloak)
    .withCopyContentToContainer([
      {
        content: readFileSync(REALM_FILE, "utf8"),
        target: `/opt/keycloak/data/import/${REALM}.json`,
      },
    ])
    .withCommand(["start-dev", "--import-realm"])
    .withWaitStrategy(
      Wait.forHttp(`/realms/${REALM}/.well-known/openid-configuration`, KEYCLOAK_PORT),
    )
    .withStartupTimeout(STARTUP_TIMEOUT_MS)
    .start()
}

function startCamunda(leg: C8Leg, network: StartedNetwork): Promise<StartedTestContainer> {
  return new GenericContainer(leg.image)
    .withNetwork(network)
    .withExposedPorts(REST_PORT, MONITORING_PORT)
    .withEnvironment({
      ...SETTINGS.camunda,
      ...SETTINGS.storage[STORAGE],
      ...SETTINGS.security[leg.security],
    })
    .withWaitStrategy(Wait.forHttp("/actuator/health/status", MONITORING_PORT))
    .withStartupTimeout(STARTUP_TIMEOUT_MS)
    .start()
}

/** A token of the client credentials grant, asked for anew. */
export async function clientToken(
  login: Extract<C8Login, { readonly type: "clientCredentials" }>,
): Promise<string> {
  const answer = await fetch(login.tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: login.clientId,
      client_secret: login.clientSecret,
    }),
  })
  if (!answer.ok) throw new Error(`${login.tokenEndpoint}: HTTP ${answer.status}`)
  return ((await answer.json()) as { readonly access_token: string }).access_token
}

async function authorizationOf(login: C8Login): Promise<Environment> {
  if (login.type === "none") return {}
  if (login.type === "basic") {
    const pair = Buffer.from(`${login.username}:${login.password}`).toString("base64")
    return { Authorization: `Basic ${pair}` }
  }
  return { Authorization: `Bearer ${await clientToken(login)}` }
}

/** The cluster c8-core's seed talks to: its REST root, `fetch` signed in as `login`, the clock. */
export function seedEngineOf(url: string, login: C8Login): C8SeedEngine {
  return {
    url,
    send: async (target, request) =>
      fetch(target, {
        ...request,
        headers: { ...request.headers, ...(await authorizationOf(login)) },
      }),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  }
}

async function untilCredentialsWork(url: string, login: C8Login): Promise<void> {
  const deadline = Date.now() + CREDENTIALS_READY_MS
  for (;;) {
    const answer = await fetch(`${url}/topology`, { headers: await authorizationOf(login) })
    if (answer.ok && (await answer.text()).includes('"leader"')) return
    if (Date.now() > deadline) {
      throw new Error(`${url} does not accept the seeding login: HTTP ${answer.status}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

/** The realm's person alice at the mapped Keycloak's realm `realm`: a user with the reader's reads. */
function personOf(realm: string): C8Person {
  const frontend = SETTINGS.keycloak.KC_HOSTNAME
  if (frontend === undefined) throw new Error("The stack's Keycloak names no KC_HOSTNAME")
  return {
    authorizationEndpoint: `${realm}/protocol/openid-connect/auth`,
    tokenEndpoint: `${realm}/protocol/openid-connect/token`,
    clientId: "pulse-person",
    username: "alice",
    password: "alice-password",
    frontend,
  }
}

/**
 * The seeding login and the reader of the leg's security, as the settings and the realm name them,
 * and with OIDC the person.
 */
function loginsOf(security: string, keycloak: StartedTestContainer | undefined) {
  if (keycloak !== undefined) {
    const host = loopbackHostOf(keycloak.getHost())
    const issuer = `http://${host}:${keycloak.getMappedPort(KEYCLOAK_PORT)}/realms/${REALM}`
    const client = (name: string): C8Login => ({
      type: "clientCredentials",
      tokenEndpoint: `${issuer}/protocol/openid-connect/token`,
      clientId: `pulse-${name}`,
      clientSecret: `${name}-secret`,
      audience: AUDIENCE,
    })
    return { seed: client("seed"), reader: client("reader"), person: personOf(issuer) }
  }
  if (security === "basic") {
    const user = (name: string): C8Login => ({
      type: "basic",
      username: name,
      password: `${name}-password`,
    })
    return { seed: user("seed"), reader: user("reader") }
  }
  const none: C8Login = { type: "none" }
  return { seed: none, reader: none }
}

async function stopAll(containers: readonly StartedTestContainer[], network: StartedNetwork) {
  const stopped = await Promise.allSettled([...containers].reverse().map((c) => c.stop()))
  await network.stop()
  const failure = stopped.find((outcome) => outcome.status === "rejected")
  if (failure !== undefined) throw failure.reason
}

/** Starts the leg's cluster, Keycloak first with OIDC, and waits until it takes the seeding login. */
export async function startC8Cluster(leg: C8Leg): Promise<RunningC8Cluster> {
  const network = await new Network().start()
  const started: StartedTestContainer[] = []
  try {
    const keycloak = leg.security === "oidc" ? await startKeycloak(network) : undefined
    if (keycloak !== undefined) started.push(keycloak)
    const camunda = await startCamunda(leg, network)
    started.push(camunda)
    const url = `http://${camunda.getHost()}:${camunda.getMappedPort(REST_PORT)}/v2`
    const cluster = {
      url,
      ...loginsOf(leg.security, keycloak),
      stop: () => stopAll(started, network),
    }
    await untilCredentialsWork(url, cluster.seed)
    return cluster
  } catch (error: unknown) {
    await stopAll(started, network).catch(() => undefined)
    throw error
  }
}
