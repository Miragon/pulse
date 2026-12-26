/**
 * A write on a Camunda 8 cluster whose token endpoint gives no answer: the token request itself may
 * have been taken, the write never left, whichever of its requests waited for the token. So its
 * audit line says failed, its answer promises no change, and the cluster's floors stay.
 */

import { describe, expect, it } from "vitest"
import { contractRuntimeOf } from "../lib/engine/engine-runtime.js"
import { createOwnerCache } from "../lib/engine/per-engine.js"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import { reset, startRawEngine } from "../lib/engine/test-support/raw-engine.js"
import { auditedWrites, auditLines, closing, served } from "./test-support/audited-writes.js"

auditedWrites()

const KEY = "2251799813685249"

describe("a write on a cluster that never got its token", () => {
  it.each([
    ["engine_retry_incident", { incidentId: KEY }],
    ["engine_change_variable", { processInstanceId: KEY, variableName: "n", valueJson: "1" }],
    ["engine_cancel_process_instance", { processInstanceId: KEY, reason: "a duplicate" }],
  ])("%s failed: it sent nothing and drops no floor", async (name, args) => {
    const endpoint = closing(await startRawEngine({ "POST /token": reset }))
    const cluster = closing(await startRawEngine({}))
    const auth = {
      type: "clientCredentials",
      tokenEndpoint: `${endpoint.baseUrl}/token`,
      clientId: "pulse",
      clientSecret: "a-client-secret",
    } as const
    const registry = createEngineRegistry(
      [{ id: "c8", baseUrl: cluster.baseUrl, flavor: "camunda8", readOnly: false, auth }],
      () => {
        throw new Error("no Camunda 7 engine here")
      },
      { authenticated: true, contractRuntime: contractRuntimeOf },
    )
    const backend = registry.backends.get("c8")
    if (backend === undefined) throw new Error("no such cluster")
    const floor = createOwnerCache<number>({ maxEntries: 1, maxCallers: 1, dropOnWrite: true })
    let reads = 0
    const count = () => floor(backend, "counts", () => Promise.resolve(++reads))

    await count()
    const answer = await served(registry)(name, args)
    expect(answer).toHaveProperty("isError", true)
    expect(JSON.stringify(answer)).not.toMatch(/may (still )?have/)
    expect(auditLines()).toEqual([expect.stringMatching(new RegExp(`^write ${name} failed `))])
    expect([endpoint.seen.length, cluster.seen.length]).toEqual([1, 0])
    await count()
    expect(reads).toBe(1)
  })
})
