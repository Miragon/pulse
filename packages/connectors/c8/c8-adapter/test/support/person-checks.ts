import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { ConformanceKit, type ConformanceHarness } from "@miragon/pulse-engine-core/testing"
import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import type { C8Adapter } from "../../src/index.js"
import { MULTI_TENANT, SECURITY, authorizationOf, type RunningCluster } from "./engine-container.js"
import { retryHarnessOf } from "./incident-retries.js"
import { signInAs, type PersonSignIn } from "./person-sign-in.test-support.js"
import { variableHarnessOf } from "./variable-changes.js"

interface Persons {
  readonly adapter: C8Adapter
  clusterOf(): RunningCluster
  harnessOf(): ConformanceHarness
  runtimeOf(credentials: EngineCredentials): ProcessRuntime
  alice(): Promise<PersonSignIn>
  bob(): Promise<PersonSignIn>
}

interface Me {
  readonly username?: string | null
}

type Claims = Readonly<Record<string, unknown>>

const PERSON_CLIENT = "pulse-person"
const READER_CLIENT = "pulse-reader"
const AUDIENCE = "camunda"
const INCIDENTS_READ = 10

function personsOf(
  adapter: C8Adapter,
  clusterOf: () => RunningCluster,
  harnessOf: () => ConformanceHarness,
): Persons {
  let alice: Promise<PersonSignIn> | undefined
  let bob: Promise<PersonSignIn> | undefined
  return {
    adapter,
    clusterOf,
    harnessOf,
    runtimeOf: (credentials) => adapter.runtime({ endpoint: clusterOf().url, credentials }),
    alice: () => (alice ??= signInAs(clusterOf(), "alice")),
    bob: () => (bob ??= signInAs(clusterOf(), "bob")),
  }
}

function claimsOf(token: string): Claims {
  const [, payload = ""] = token.split(".")
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Claims
}

async function bearerOf(credentials: EngineCredentials): Promise<string> {
  const { Authorization: header = "" } = await authorizationOf(credentials)
  return header.replace(/^Bearer /, "")
}

async function meOf(cluster: RunningCluster, credentials: EngineCredentials): Promise<Me> {
  const answer = await fetch(`${cluster.url}/authentication/me`, {
    headers: await authorizationOf(credentials),
  })
  expect(answer.status).toBe(200)
  return (await answer.json()) as Me
}

function registerIdentityChecks(persons: Persons): void {
  test("the cluster takes alice's token as the user alice, and a client's token as no user", async () => {
    const cluster = persons.clusterOf()
    const frontend = cluster.signIn?.frontend ?? expect.fail("the cluster runs no Keycloak")
    const { credentials } = await persons.alice()
    const token = await bearerOf(credentials)

    expect(claimsOf(token)).toMatchObject({
      iss: `${frontend}/realms/pulse`,
      azp: PERSON_CLIENT,
      preferred_username: "alice",
    })
    expect(claimsOf(token)).not.toHaveProperty("client_id")
    expect([claimsOf(token).aud].flat()).toContain(AUDIENCE)
    expect(await meOf(cluster, credentials)).toMatchObject({ username: "alice" })
    expect(claimsOf(await bearerOf(cluster.reader))).toMatchObject({ client_id: READER_CLIENT })
    expect((await meOf(cluster, cluster.reader)).username ?? null).toBeNull()
  })

  test("alice reads what the reader reads, not nothing", async () => {
    const { runtime, world } = persons.harnessOf()
    const person = persons.runtimeOf((await persons.alice()).credentials)
    const id = world.instanceIds["DSP-3001"]

    const [definitions, personDefinitions, detail, personDetail] = await Promise.all([
      runtime.listDefinitions(),
      person.listDefinitions(),
      runtime.getInstanceDetail(id),
      person.getInstanceDetail(id),
    ])

    expect(personDefinitions.length).toBeGreaterThan(0)
    expect(personDefinitions).toEqual(definitions)
    expect(personDetail).toBeDefined()
    expect(personDetail).toEqual(detail)
  })

  test("bob, a user the cluster grants nothing, reads nothing rather than failing", async () => {
    const { credentials } = await persons.bob()
    const runtime = persons.runtimeOf(credentials)

    expect(await meOf(persons.clusterOf(), credentials)).toMatchObject({ username: "bob" })
    expect(await runtime.listDefinitions()).toEqual([])
    expect(await runtime.searchIncidents({}, { limit: INCIDENTS_READ })).toEqual({ items: [] })
  })
}

function registerRenewal(persons: Persons): void {
  test("alice's sign-in renews by its refresh token once its access token expired, and reads on as alice", async () => {
    const alice = await persons.alice()
    const runtime = persons.runtimeOf(alice.credentials)
    const before = await runtime.listDefinitions()
    const expired = await bearerOf(alice.credentials)
    const unrenewed = alice.refreshes()

    await alice.expire()
    const after = await runtime.listDefinitions()

    expect(alice.record.refreshToken).toBeDefined()
    expect(alice.record.scope?.split(" ")).toContain("offline_access")
    expect(after).toEqual(before)
    expect([unrenewed, alice.refreshes()]).toEqual([0, 1])
    expect(await bearerOf(alice.credentials)).not.toBe(expired)
    expect(await meOf(persons.clusterOf(), alice.credentials)).toMatchObject({ username: "alice" })
  })
}

function registerPersonWrites(persons: Persons): void {
  const asAlice = async () => {
    const cluster = persons.clusterOf()
    const { world } = persons.harnessOf()
    const { credentials } = await persons.alice()
    return { prepared: { cluster, runtime: persons.runtimeOf(credentials), world }, credentials }
  }
  new ConformanceKit(test).registerIncidentRetryLaws(async () => {
    const { prepared, credentials } = await asAlice()
    return retryHarnessOf(persons.adapter, prepared, credentials)
  })
  new ConformanceKit(test).registerVariableChangeLaws(async () => {
    const { prepared, credentials } = await asAlice()
    return variableHarnessOf(persons.adapter, prepared, credentials)
  })
}

export function registerPersonChecks(
  adapter: C8Adapter,
  clusterOf: () => RunningCluster,
  harnessOf: () => ConformanceHarness,
): void {
  if (SECURITY !== "oidc" || MULTI_TENANT) {
    return
  }
  describe("a person signed in with PKCE, as Pulse for VS Code hands the sign-in", () => {
    const persons = personsOf(adapter, clusterOf, harnessOf)
    registerIdentityChecks(persons)
    registerRenewal(persons)
    registerPersonWrites(persons)
  })
}
