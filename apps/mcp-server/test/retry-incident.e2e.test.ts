import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"
import { bootServer } from "./boot-server.js"
import { clusterWorld, INSTANCE_KEY } from "./engine-goldens/c8-cluster-world.js"
import {
  type EngineAnswer,
  type FakeC8Cluster,
  startC8Cluster,
} from "./engine-goldens/fake-c8-cluster.js"

/**
 * `engine_retry_incident` on the server's own Camunda 8 wire (#842 S5): through the real boot under
 * OAuth, the client signed in as `demo`, against the loopback cluster and its token endpoint, which
 * record every request in the order it arrived. The cluster's profile says `"readOnly": false`; one
 * that leaves it out takes no write, alone or as the default beside a Camunda 7 engine. Its
 * refusals are the error-path goldens (`write-*` in `__golden__/error-paths-c8`).
 */

const SECRET = "ENGINE_SECRET_C8_CLIENT"

const RETRIED_INCIDENT_KEY = "2251799813685387"
const JOB_KEY = "2251799813685388"

/** The world's order with an open incident of its charge's job, out of retries. */
const INCIDENT = {
  incidentKey: RETRIED_INCIDENT_KEY,
  processDefinitionId: "pulse-order",
  processDefinitionKey: "2251799813685326",
  processInstanceKey: INSTANCE_KEY,
  errorType: "JOB_NO_RETRIES",
  elementId: "Activity_ChargePayment",
  creationTime: "2026-11-15T08:42:01.002Z",
  state: "ACTIVE",
  jobKey: JOB_KEY,
}

/** The world, that incident by its key, and its job's update and resolution taken. */
const retrying: EngineAnswer = (request) => {
  if (request.target === `/v2/incidents/${RETRIED_INCIDENT_KEY}`) return { body: INCIDENT }
  return request.method === "GET" || request.target.endsWith("/search")
    ? clusterWorld(request)
    : { status: 204, raw: "" }
}

let log: MockInstance<(line: string) => void>
const clusters: FakeC8Cluster[] = []

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(clusters.splice(0).map((cluster) => cluster.close()))
})

async function clusterOf(answer: EngineAnswer) {
  const cluster = await startC8Cluster(answer)
  clusters.push(cluster)
  return cluster
}

/** The server over `profiles` and the cluster's secret, signed in or not, with `env`. */
function bootOver(profiles: object, signedIn: boolean, env: Record<string, string> = {}) {
  return bootServer({
    signedIn,
    env: {
      ENGINE_BASE_URL: undefined,
      ENGINES_JSON: JSON.stringify(profiles),
      [SECRET]: "s3cret-of-the-client",
      ...env,
    },
  })
}

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

describe("engine_retry_incident on a writable cluster", () => {
  it("sets the job's retries to 1, then resolves the incident, one reference in both bodies, the audit line and the answer", async () => {
    const cluster = await clusterOf(retrying)
    const c8 = { ...cluster.profile(SECRET), readOnly: false }
    const server = await bootOver({ profiles: { c8 } }, true)
    try {
      const result = await server.client.callTool({
        name: "engine_retry_incident",
        arguments: { engine: "c8", incidentId: RETRIED_INCIDENT_KEY },
      })
      const [line = ""] = log.mock.calls
        .map(([logged]) => String(logged))
        .filter((logged) => logged.startsWith("write "))
      const ref = /^write engine_retry_incident done ref=(\d+) engine="c8" caller="demo" /.exec(
        line,
      )?.[1]
      expect(ref).toMatch(/^[1-9]\d*$/)
      expect(JSON.parse(textOf(result))).toEqual({
        success: true,
        incidentId: RETRIED_INCIDENT_KEY,
        retries: 1,
        operationReference: Number(ref),
      })
      expect(cluster.tokenEndpoint.requests.map(({ method }) => method)).toEqual(["POST"])
      expect(
        cluster.cluster.requests.map(({ method, target, body }) => [method, target, body]),
      ).toEqual([
        ["GET", "/v2/topology", undefined],
        ["GET", `/v2/incidents/${RETRIED_INCIDENT_KEY}`, undefined],
        ["PATCH", `/v2/jobs/${JOB_KEY}`, `{"changeset":{"retries":1},"operationReference":${ref}}`],
        [
          "POST",
          `/v2/incidents/${RETRIED_INCIDENT_KEY}/resolution`,
          `{"operationReference":${ref}}`,
        ],
      ])
    } finally {
      await server.close()
    }
  })

  it("is not listed where the server has no OAuth, though the profile says false", async () => {
    const cluster = await clusterOf(retrying)
    const c8 = { ...cluster.profile(SECRET), readOnly: false }
    const server = await bootOver({ profiles: { c8 } }, false, {
      MCP_ACTIVE_MODULES: "engine:admin",
    })
    try {
      const { tools } = await server.client.listTools()
      expect(tools.map(({ name }) => name)).not.toContain("engine_retry_incident")
      expect(cluster.sent()).toEqual([])
    } finally {
      await server.close()
    }
  })
})

describe("engine_retry_incident beside a Camunda 7 engine, a read-only cluster the default", () => {
  it("offers both engines, the cluster so a call naming it hears why, and refuses the default with ENGINE_READ_ONLY, sending nothing", async () => {
    const cluster = await clusterOf(retrying)
    const profiles = {
      defaultProfile: "c8",
      profiles: { c8: cluster.profile(SECRET), shop: { url: "http://127.0.0.1:1/engine-rest" } },
    }
    const server = await bootOver(profiles, false, { MCP_ACTIVE_MODULES: "engine:admin" })
    try {
      const { tools } = await server.client.listTools()
      const retry = tools.find(({ name }) => name === "engine_retry_incident")
      expect(retry?.inputSchema.properties?.engine).toEqual({
        type: "string",
        enum: ["c8", "shop"],
      })
      const result = await server.client.callTool({
        name: "engine_retry_incident",
        arguments: { incidentId: RETRIED_INCIDENT_KEY },
      })
      expect(textOf(result)).toBe(
        '[ENGINE_READ_ONLY] Engine "c8" is read-only on this server: its profile is a Camunda 8 ' +
          'one, read-only unless it says "readOnly": false, so no tool writes to it. Nothing was sent.',
      )
      expect(cluster.sent()).toEqual([])
    } finally {
      await server.close()
    }
  })
})
