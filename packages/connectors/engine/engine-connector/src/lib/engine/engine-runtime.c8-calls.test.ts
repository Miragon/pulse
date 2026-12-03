/**
 * A cluster's runtime kept past the tool call it was built in (#767, the follow-up of #828's open
 * points): it shares a count only among the reads of that call (`currentMcpCall`), so held into a
 * later call, read outside any or built outside any call (an engine suite's), it reads every count
 * anew. #828's engine suite held one across the seeding of its tenant world, and the versions of a
 * process deployed after the first read came back as the earlier read's [].
 */

import { describe, expect, it } from "vitest"
import { BpmnProcessId } from "@miragon/pulse-engine-core"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { createC8Connection } from "./c8-connection.js"
import { c8RuntimeOf } from "./engine-runtime.js"
import type { ContractRuntime } from "./resolve-engine.js"
import { c8Platform, CLUSTER, json } from "./test-support/c8-platform.js"

const ORDER = BpmnProcessId("pulse-order")
const VERSIONS = "POST /v2/process-definitions/search"
const VERSION_ONE = {
  processDefinitionKey: "2251799813685249",
  processDefinitionId: "pulse-order",
  version: 1,
  tenantId: "<default>",
}

/** A cluster that deploys `pulse-order` when the test says so, and the server's runtime of it. */
function deploying(): {
  readonly runtime: ContractRuntime
  readonly deploy: () => void
  readonly versionReads: () => number
} {
  let deployed = false
  const items = () => (deployed ? [VERSION_ONE] : [])
  const platform = c8Platform({
    "GET /v2/topology": () => json({ gatewayVersion: "8.10.9", brokers: [] }),
    [VERSIONS]: () =>
      json({ items: items(), page: { totalItems: items().length, hasMoreTotalItems: false } }),
    "POST /v2/process-definitions/statistics/process-instances-by-version": () =>
      json({ items: [] }),
  })
  const connection = createC8Connection(
    { id: "c8", baseUrl: CLUSTER },
    { type: "none" },
    {},
    platform,
  )
  return {
    runtime: c8RuntimeOf(connection),
    deploy: () => {
      deployed = true
    },
    versionReads: () =>
      platform.sent.filter(({ method, path }) => `${method} ${path}` === VERSIONS).length,
  }
}

const inACall = <T>(read: () => Promise<T>): Promise<T> => runWithMcpRequestInfo({}, read)

const DEPLOYED = [{ definition: { version: 1 }, running: 0, withIncident: 0, incidents: 0 }]

describe("c8RuntimeOf: a runtime kept past its call", () => {
  it("reads a process's versions anew in a later call, after a deployment", async () => {
    const { runtime, deploy, versionReads } = deploying()
    const held = await inACall(async () => {
      const call = runtime()
      expect(await call.listVersions(ORDER, null)).toEqual([])
      return call
    })

    deploy()

    expect(await inACall(() => held.listVersions(ORDER, null))).toMatchObject(DEPLOYED)
    expect(await inACall(() => held.listVersions(ORDER, null))).toMatchObject(DEPLOYED)
    expect(versionReads()).toBe(3)
  })

  it("reads anew outside any call, after a deployment", async () => {
    const { runtime, deploy } = deploying()
    const held = await inACall(async () => {
      const call = runtime()
      await call.listVersions(ORDER, null)
      return call
    })

    deploy()

    expect(await held.listVersions(ORDER, null)).toMatchObject(DEPLOYED)
  })

  it("built outside any call, as an engine suite builds one, reads every count anew", async () => {
    const { runtime, deploy, versionReads } = deploying()
    const suite = runtime()

    expect(await suite.listVersions(ORDER, null)).toEqual([])
    deploy()
    expect(await suite.listVersions(ORDER, null)).toMatchObject(DEPLOYED)
    expect(await inACall(() => suite.listVersions(ORDER, null))).toMatchObject(DEPLOYED)
    expect(versionReads()).toBe(3)
  })
})
