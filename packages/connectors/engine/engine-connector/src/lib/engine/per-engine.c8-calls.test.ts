/**
 * A floor's or a gate's read on a cluster that one call starts and another joins or queues behind
 * (#767, the follow-up of #828): a cluster's runtime shares a count only among the reads of the
 * tool call it was built in (`currentMcpCall`), and a read runs in the call that started it, so
 * the read one call started shares its counts in that call while another waits on it, the joiner
 * gets its answer, and a read a gate queued behind another call's runs in its own call.
 */

import { describe, expect, it } from "vitest"
import { C8Runtime, type CamundaTransport } from "@miragon/pulse-c8-core"
import { BpmnProcessId } from "@miragon/pulse-engine-core"
import { currentMcpCall, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { floor, type Reading } from "./floor.js"
import { createOwnerGate } from "./per-engine.js"
import type { ResolvedContractEngine } from "./resolve-engine.js"

const COUNTS = "POST /incidents/search"
const ORDER = { bpmnProcessId: BpmnProcessId("pulse-order") }
const OWNER = {}

/** A cluster that answers each incident count with how many it answered before, once let go. */
function cluster() {
  const sent: string[] = []
  let letGo: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    letGo = resolve
  })
  const answer = async (route: string) => {
    sent.push(route)
    if (route === "GET /topology") return { gatewayVersion: "8.10.9", brokers: [] }
    const total = sent.filter((each) => each === COUNTS).length
    await held
    return { items: [], page: { totalItems: total, hasMoreTotalItems: false } }
  }
  const transport: CamundaTransport = {
    get: (path) => answer(`GET ${path}`),
    post: (path) => answer(`POST ${path}`),
    text: () => Promise.reject(new Error("no diagram")),
    failure: () => undefined,
  }
  const wordsOf = () => ({ message: "failed" })
  return {
    sent,
    letGo: () => letGo(),
    /** The server's runtime of a call: it reads for the tool call it was built in. */
    runtime: () => C8Runtime.over(transport, { wordsOf, currentCall: currentMcpCall }),
  }
}

/** Lets every reaction queued so far run. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("a cluster's read that one call starts and another waits on", () => {
  it("answers a call that joins a floor's read with the read the first call shares", async () => {
    const { sent, letGo, runtime } = cluster()
    const engine = { engineId: "c8", dialect: "c8", backend: { runtime } }
    const counted = floor(async ({ runtime: read }: Reading) => [
      (await read.countIncidents(ORDER)).count,
      (await read.countIncidents(ORDER)).count,
    ])
    const call = () =>
      runWithMcpRequestInfo({}, () => counted(engine as unknown as ResolvedContractEngine))

    const first = call()
    await settled()
    const joined = call()
    letGo()

    expect(await first).toEqual([1, 1])
    expect(await joined).toEqual([1, 1])
    expect(sent.filter((route) => route === COUNTS)).toHaveLength(1)
  })

  it("reads in its own call where a gate queued it behind another call's read", async () => {
    const { sent, letGo, runtime } = cluster()
    const gate = createOwnerGate()
    const call = () =>
      runWithMcpRequestInfo({}, () => {
        const read = runtime()
        return gate(OWNER, async () => [
          (await read.countIncidents(ORDER)).count,
          (await read.countIncidents(ORDER)).count,
        ])
      })

    const first = call()
    const queued = call()
    await settled()
    letGo()

    expect(await first).toEqual([1, 1])
    expect(await queued).toEqual([2, 2])
    expect(sent.filter((route) => route === COUNTS)).toHaveLength(2)
  })
})
