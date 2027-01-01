import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { clusterWorld, INSTANCE_KEY } from "./engine-goldens/c8-cluster-world.js"
import { type FakeC8Cluster, startC8Cluster } from "./engine-goldens/fake-c8-cluster.js"

/**
 * Where an instance of a Camunda 8 cluster waits and why, for the model (#841 M1):
 * `engine_inspect_process_instance` over the real boot with a camunda8 profile of the client
 * credentials grant against a loopback cluster and token endpoint (the cluster's world, a copy held
 * equal to the C8 adapter's): listed on the read-only floor of a server of the cluster alone, its
 * instance by its key in Camunda 7's keys, an id the cluster gives no instance refused with nothing
 * sent, and a business key it finds none of said as the cluster answers, as exported.
 */

const TOOL = "engine_inspect_process_instance"

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

describe("an instance's inspection on a Camunda 8 cluster", () => {
  let c8: FakeC8Cluster
  let server: BootedServer

  beforeAll(async () => {
    c8 = await startC8Cluster(clusterWorld)
    server = await bootServer({
      env: {
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({ profiles: { c8: c8.profile("ENGINE_SECRET_C8_CLIENT") } }),
        ENGINE_SECRET_C8_CLIENT: "s3cret-of-the-client",
      },
    })
  })

  afterAll(async () => {
    await server?.close()
    await c8?.close()
  })

  const inspect = (args: Record<string, unknown>) =>
    server.client.callTool({ name: TOOL, arguments: { engine: "c8", ...args } })

  it("is listed for the model on the read-only floor of a server of the cluster alone", async () => {
    const { tools } = await server.client.listTools()
    expect(tools.map(({ name }) => name)).toContain(TOOL)
  })

  it("reads an instance by its key in Camunda 7's keys, the cluster's words and nulls named", async () => {
    const result = await inspect({ processInstanceId: INSTANCE_KEY })
    expect(result.isError, textOf(result)).not.toBe(true)
    expect(JSON.parse(textOf(result))).toMatchObject({
      id: INSTANCE_KEY,
      definition: { key: "pulse-order", version: 2 },
      state: "ACTIVE",
      waitingAt: [
        {
          activityId: "Activity_ChargePayment",
          kind: "workerTask",
          jobId: "9007199254741003",
          retries: 3,
        },
      ],
      incidents: [],
      unread: [
        "waitingAt.activityType",
        "waitingAt.workerId",
        "waitingAt.lockExpirationTime",
        "waitingAt.errorMessage",
      ],
    })
  })

  it("refuses an id the cluster gives no instance before sending anything", async () => {
    const sent = c8.cluster.requests.length
    const refused = await inspect({ processInstanceId: "pi-1" })
    expect(textOf(refused)).toBe(
      '[INVALID_SELECTION] processInstanceId "pi-1" is no instance on engine "c8": it takes the ' +
        "instance's numeric processInstanceKey.",
    )
    expect(c8.cluster.requests).toHaveLength(sent)
  })

  it("says a business key it finds none of as the cluster answers it, as exported", async () => {
    const none = await inspect({ businessKey: "ORD-9999" })
    expect(textOf(none)).toMatch(
      /^\[NOT_FOUND\] No process instance with businessKey "ORD-9999", running or in the history \(engine c8\)\. A cluster answers as exported:/,
    )
  })
})
