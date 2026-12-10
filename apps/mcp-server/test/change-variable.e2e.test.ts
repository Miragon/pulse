import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"
import { bootServer } from "./boot-server.js"
import { clusterWorld, INSTANCE_KEY } from "./engine-goldens/c8-cluster-world.js"
import {
  type EngineAnswer,
  type LoopbackServer,
  startC8Cluster,
  startC8Engine,
} from "./engine-goldens/fake-c8-cluster.js"

/**
 * `engine_change_variable` through the real boot (#842 S9): a number past 2^53 reaches the engine
 * with every digit on both dialects, since its value travels as JSON text from the call to the
 * request. On the server's own Camunda 8 wire under OAuth, the client signed in as `demo`, the
 * loopback cluster takes the instance's read and the variable in the instance's own scope, with
 * the reference the audit line names; on a loopback Camunda 7 engine, the instance and the
 * variable's type read first, the variable keeps its Long.
 */

const SECRET = "ENGINE_SECRET_C8_CLIENT"
const BEYOND_2_53 = "9007199254740993"

let log: MockInstance<(line: string) => void>
const closers: (() => Promise<void>)[] = []

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(closers.splice(0).map((close) => close()))
})

/** The server over `profiles` and the cluster's secret, signed in. */
const bootOver = (profiles: object) =>
  bootServer({
    signedIn: true,
    env: {
      ENGINE_BASE_URL: undefined,
      ENGINES_JSON: JSON.stringify(profiles),
      [SECRET]: "s3cret-of-the-client",
    },
  })

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

/** The audit line's reference of the one write the call made. */
const referenceOf = (tool: string): string | undefined => {
  const line = log.mock.calls.map(([logged]) => String(logged)).find((l) => l.startsWith("write "))
  return new RegExp(`^write ${tool} done ref=(\\d+) engine="\\w+" caller="demo" `).exec(
    line ?? "",
  )?.[1]
}

/** The world, and the variable's write taken. */
const changing: EngineAnswer = (request) =>
  request.method === "PUT" ? { status: 204, raw: "" } : clusterWorld(request)

describe("engine_change_variable keeps every digit of a number past 2^53", () => {
  it("on a writable cluster: the instance read running, the variable set in its own scope with the audit line's reference", async () => {
    const cluster = await startC8Cluster(changing)
    closers.push(() => cluster.close())
    const server = await bootOver({
      profiles: { c8: { ...cluster.profile(SECRET), readOnly: false } },
    })
    try {
      const result = await server.client.callTool({
        name: "engine_change_variable",
        arguments: {
          engine: "c8",
          processInstanceId: INSTANCE_KEY,
          variableName: "ledger",
          valueJson: BEYOND_2_53,
        },
      })
      const ref = referenceOf("engine_change_variable")
      expect(ref).toMatch(/^[1-9]\d*$/)
      expect(JSON.parse(textOf(result))).toEqual({
        success: true,
        processInstanceId: INSTANCE_KEY,
        variableName: "ledger",
        operationReference: Number(ref),
      })
      expect(
        cluster.cluster.requests.map(({ method, target, body }) => [method, target, body]),
      ).toEqual([
        ["GET", "/v2/topology", undefined],
        ["GET", `/v2/process-instances/${INSTANCE_KEY}`, undefined],
        [
          "PUT",
          `/v2/element-instances/${INSTANCE_KEY}/variables`,
          `{"variables":{"ledger":${BEYOND_2_53}},"local":true,"operationReference":${ref}}`,
        ],
      ])
    } finally {
      await server.close()
    }
  })

  it("on Camunda 7: the variable keeps its Long, its digits whole in the body", async () => {
    const engine: LoopbackServer = await startC8Engine((request) => {
      if (request.method === "PUT") return { status: 204, raw: "" }
      return request.target.includes("/variables/")
        ? { body: { value: 1, type: "Long", valueInfo: {} } }
        : { body: { id: "pi-1", ended: false, suspended: false } }
    })
    closers.push(() => engine.close())
    const server = await bootOver({ profiles: { shop: { url: `${engine.origin}/engine-rest` } } })
    try {
      const result = await server.client.callTool({
        name: "engine_change_variable",
        arguments: {
          engine: "shop",
          processInstanceId: "pi-1",
          variableName: "ledger",
          valueJson: BEYOND_2_53,
        },
      })
      expect(JSON.parse(textOf(result))).toEqual({
        success: true,
        processInstanceId: "pi-1",
        variableName: "ledger",
        type: "Long",
      })
      expect(engine.requests.map(({ method, target, body }) => [method, target, body])).toEqual([
        ["GET", "/engine-rest/process-instance/pi-1", undefined],
        [
          "GET",
          "/engine-rest/process-instance/pi-1/variables/ledger?deserializeValue=false",
          undefined,
        ],
        [
          "PUT",
          "/engine-rest/process-instance/pi-1/variables/ledger",
          `{"value":${BEYOND_2_53},"type":"Long"}`,
        ],
      ])
      expect(referenceOf("engine_change_variable")).toMatch(/^[1-9]\d*$/)
    } finally {
      await server.close()
    }
  })
})
