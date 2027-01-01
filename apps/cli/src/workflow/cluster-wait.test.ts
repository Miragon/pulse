/**
 * `pulse wait` on a cluster over the cluster's port: the looks until one is settled or the time is
 * over, the view after them, each failure of exit 9 in words that hold on a cluster, and what is
 * refused before the port is asked.
 */

import { describe, expect, it } from "vitest"
import { ENDED_INSTANCE, ORDER, ORDER_INSTANCE } from "../../test/support/cluster-inspection.js"
import { waitingOn } from "../../test/support/cluster-waiting.js"
import { rejected } from "../../test/support/failure.js"
import type { ClusterLook, ClusterWaitOutcome } from "../engine-port/cluster-waiting.js"
import { clusterWait, type ClusterWaitOptions, FOLLOWING_LOOKS } from "./cluster-wait.js"
import type { Selection } from "./select.js"

const ENDED = { kind: "ended" } as const
const PACK = { kind: "activity", id: "Pack" } as const

const OPTIONS: ClusterWaitOptions = {
  selection: { id: ORDER, latest: false },
  until: [ENDED],
  failOnIncident: true,
  timeoutMs: 20_000,
  variables: true,
  dryRun: false,
}

const PENDING: ClusterLook = {
  settled: false,
  outcome: { kind: "pending", id: ORDER, truncated: false },
}
const settled = (outcome: ClusterWaitOutcome): ClusterLook => ({ settled: true, outcome })
const doubted = (outcome: ClusterWaitOutcome): ClusterLook => ({ settled: false, outcome })
const HELD = settled({ kind: "held", id: ORDER, until: ENDED })

async function failureOf(
  look: ClusterLook,
  options: Partial<ClusterWaitOptions> = {},
  instance = ORDER_INSTANCE,
) {
  const { deps } = waitingOn([look], instance)
  const result = await clusterWait(deps, { ...OPTIONS, ...options })
  if (result.kind !== "view") throw new Error("no view")
  expect(result.view).not.toHaveProperty("waited")
  return { view: result.view, failure: result.failure }
}

async function refusal(look: ClusterLook, selection: Selection = OPTIONS.selection) {
  const { deps, inspected } = waitingOn([look])
  const { code, message, details } = await rejected(clusterWait(deps, { ...OPTIONS, selection }))
  expect(inspected).toEqual([])
  return { code, message, hint: details.hint }
}

describe("pulse wait on a cluster", () => {
  it("looks in Camunda 7's rhythm until the condition holds, then shows the instance", async () => {
    const { deps, watched, inspected } = waitingOn(
      [PENDING, PENDING, PENDING, HELD],
      ENDED_INSTANCE,
    )
    const result = await clusterWait(deps, { ...OPTIONS, variables: false })

    expect(result).toEqual({
      kind: "view",
      view: {
        ...ENDED_INSTANCE,
        next: [`pulse inspect ${ORDER} --history`],
        waited: { until: "ended", elapsedMs: 1750, polls: 4 },
      },
    })
    expect(watched).toMatchObject([{ until: [ENDED], failOnIncident: true }])
    expect(inspected).toEqual([
      {
        selection: { id: ORDER, latest: false },
        variables: false,
        history: false,
        stacktrace: false,
      },
    ])
    expect(deps.notices).toEqual(["Waiting until ended (up to 20s; Ctrl-C to stop)..."])
  })

  it("reads the view again while the cluster does not show the instance there yet", async () => {
    const missing = { kind: "instance-missing", id: ORDER } as const
    const { deps, inspected } = waitingOn([HELD], ENDED_INSTANCE, [missing, missing])
    const result = await clusterWait(deps, {
      ...OPTIONS,
      selection: { businessKey: "B-1", latest: false },
    })
    expect(result).toMatchObject({ view: { id: ORDER, waited: { elapsedMs: 0, polls: 1 } } })
    expect(result).not.toHaveProperty("failure")
    expect(inspected.map(({ selection }) => selection)).toEqual(
      Array.from({ length: 3 }, () => ({ id: ORDER, latest: false })),
    )
    expect(deps.now()).toBe(750)
  })

  it("knows no instance whose view stays missing for 10 s", async () => {
    const missing = { kind: "instance-missing", id: ORDER } as const
    const { deps } = waitingOn(
      [HELD],
      ENDED_INSTANCE,
      Array.from({ length: 20 }, () => missing),
    )
    expect(await rejected(clusterWait(deps, OPTIONS))).toMatchObject({ code: "NOT_FOUND" })
    expect(deps.now()).toBe(10_000)
  })

  it("reads the view again where a running instance shows no wait after the activity", async () => {
    const held = settled({ kind: "held", id: ORDER, until: PACK })
    const busy = { ...ORDER_INSTANCE, waitingAt: [] }
    const lagging = { kind: "inspected", instance: busy } as const
    const late = waitingOn([held], ORDER_INSTANCE, [lagging])
    expect(await clusterWait(late.deps, { ...OPTIONS, until: [PACK] })).toMatchObject({
      view: { waitingAt: ORDER_INSTANCE.waitingAt },
    })
    expect(late.deps.now()).toBe(250)
    const never = waitingOn([held], busy)
    expect(await clusterWait(never.deps, { ...OPTIONS, until: [PACK] })).toMatchObject({
      view: { waitingAt: [], waited: { until: "activity:Pack", elapsedMs: 0 } },
    })
    expect(never.deps.now()).toBe(10_000)
  })

  it("reads the view again where it shows the ended instance as running", async () => {
    const running = { kind: "inspected", instance: ORDER_INSTANCE } as const
    const ended = settled({ kind: "ended", id: ORDER, state: "COMPLETED", truncated: false })
    for (const look of [HELD, ended]) {
      const { deps } = waitingOn([look], ENDED_INSTANCE, [running])
      expect(await clusterWait(deps, OPTIONS)).toMatchObject({ view: { state: "COMPLETED" } })
      expect(deps.now()).toBe(250)
    }
  })

  it("keeps the view it read where a later read fails or knows no such instance", async () => {
    const missing = { kind: "instance-missing", id: ORDER } as const
    const held = settled({ kind: "held", id: ORDER, until: PACK })
    const busy = { kind: "inspected", instance: { ...ORDER_INSTANCE, waitingAt: [] } } as const
    for (const [later, slept] of [
      [new Error("busy"), 250],
      [missing, 750],
    ] as const) {
      const { deps } = waitingOn([held], ORDER_INSTANCE, [busy, later])
      const result = await clusterWait(deps, { ...OPTIONS, until: [PACK] })
      expect(result).toMatchObject({ view: { id: ORDER, waited: { until: "activity:Pack" } } })
      expect(result).not.toHaveProperty("failure")
      expect(deps.now()).toBe(slept)
    }
    const { deps } = waitingOn([held], ORDER_INSTANCE, [missing, new Error("busy")])
    await expect(clusterWait(deps, { ...OPTIONS, until: [PACK] })).rejects.toThrow("busy")
  })

  it("reads the view once where it ended, or where no activity was waited for", async () => {
    const entered = settled({ kind: "held", id: ORDER, until: PACK })
    const incident = settled({ kind: "held", id: ORDER, until: { kind: "incident" } })
    for (const [look, instance] of [
      [entered, ENDED_INSTANCE],
      [incident, { ...ORDER_INSTANCE, waitingAt: [] }],
      [entered, { ...ORDER_INSTANCE, waitingAt: [], truncated: ["waitingAt, children: part"] }],
    ] as const) {
      const { deps, inspected } = waitingOn([look], instance)
      await clusterWait(deps, OPTIONS)
      expect(inspected).toHaveLength(1)
    }
  })

  it("takes an outcome that lag may fake at the deadline, as settled as it gets", async () => {
    const { deps } = waitingOn([doubted({ kind: "held", id: ORDER, until: { kind: "incident" } })])
    const result = await clusterWait(deps, {
      ...OPTIONS,
      until: [{ kind: "incident" }],
      timeoutMs: 1000,
    })
    expect(result).toMatchObject({
      view: { waited: { until: "incident", elapsedMs: 1000, polls: 4 } },
    })
  })

  it("fails with INCIDENT, naming what the cluster shows and no command that writes", async () => {
    const { view, failure } = await failureOf(settled({ kind: "incident", id: ORDER }))
    expect(view).toMatchObject({ id: ORDER, next: [] })
    expect(failure).toMatchObject({
      code: "INCIDENT",
      message: `Process instance ${ORDER} has an incident: JOB_NO_RETRIES at Activity_RenderLabel: ConnectException: unreachable`,
      details: {
        hint: "Fix the cause and resolve the incident on the cluster, which pulse only reads; --no-fail-on-incident keeps waiting despite incidents.",
      },
    })
  })

  it("fails with INSTANCE_ENDED before the activity, and says where it did not look", async () => {
    const until = [PACK, { kind: "activity", id: "Ship" }] as const
    const ended = { kind: "ended", id: ORDER, state: "TERMINATED", truncated: false } as const
    const whole = await failureOf(settled(ended), { until }, ENDED_INSTANCE)
    const cut = await failureOf(settled({ ...ended, truncated: true }), { until }, ENDED_INSTANCE)

    expect(whole.failure).toMatchObject({
      code: "INSTANCE_ENDED",
      message: `Process instance ${ORDER} ended (TERMINATED) before reaching activity:Pack or activity:Ship`,
      details: { hint: `\`pulse inspect ${ORDER} --history\` shows the path it took.` },
    })
    expect(cut.failure?.details.hint).toBe(
      `\`pulse inspect ${ORDER} --history\` shows the path it took. It called more instances than a wait looks into, so the activity may lie in one of the others.`,
    )
  })

  it("says of a failure shown for less than 10 s that it may be the lag", async () => {
    const lag =
      " The cluster showed this for less than 10 s, so it may be the lag of its export: wait again to be sure."
    const short = { timeoutMs: 1000, until: [PACK] }
    const incident = await failureOf(doubted({ kind: "incident", id: ORDER }), short)
    expect(incident.failure).toMatchObject({ code: "INCIDENT" })
    expect(incident.failure?.details.hint).toMatch(new RegExp(`incidents\\.${lag}$`))
    const ended = { kind: "ended", id: ORDER, state: "COMPLETED", truncated: true } as const
    const end = await failureOf(doubted(ended), short, ENDED_INSTANCE)
    expect(end.failure).toMatchObject({ code: "INSTANCE_ENDED" })
    expect(end.failure?.details.hint).toMatch(new RegExp(`in one of the others\\.${lag}$`))
  })

  it("offers the same wait for an activity, which the view may not show, and names its id", async () => {
    const options = ["--until", "'activity:a b'", "--no-fail-on-incident"]
    const { failure } = await failureOf(PENDING, {
      timeoutMs: 1000,
      until: [{ kind: "activity", id: "a b" }],
      selection: { ...OPTIONS.selection, options },
    })
    expect(failure?.details.hint).toContain(
      `the condition may hold by now: \`pulse wait ${ORDER} --until 'activity:a b' --no-fail-on-incident\` looks again. Activity ids are the ids of the BPMN elements.`,
    )
  })

  it("takes no end for the one asked for while the caller of the ended instance is unknown", async () => {
    const until = [ENDED, PACK]
    const ended = doubted({ kind: "held", id: ORDER, until: ENDED })
    const { view, failure } = await failureOf(ended, { timeoutMs: 1000, until }, ENDED_INSTANCE)
    expect(view).toMatchObject({ id: ORDER, state: "COMPLETED" })
    expect(failure).toMatchObject({ code: "WAIT_TIMEOUT" })
    expect(failure?.message).toBe(
      `Timed out after 1s waiting until ended or activity:Pack (process instance ${ORDER})`,
    )
    expect(failure?.details).toMatchObject({
      hint: expect.stringMatching(
        /^It ended, but .* Wait for at least 10 s, or for the key/,
      ) as unknown,
      data: { until: ["ended", "activity:Pack"], elapsedMs: 1000, polls: 4 },
    })
  })

  it("takes an activity that the called instance entered, which holds for its caller too", async () => {
    const { deps } = waitingOn([doubted({ kind: "held", id: ORDER, until: PACK })])
    expect(await clusterWait(deps, { ...OPTIONS, timeoutMs: 1000, until: [PACK] })).toMatchObject({
      view: { waited: { until: "activity:Pack", elapsedMs: 1000 } },
    })
  })

  it("times out with what the cluster shows, which the instance may have left by now", async () => {
    const { failure } = await failureOf(PENDING, { timeoutMs: 1000 })
    expect(failure).toMatchObject({
      code: "WAIT_TIMEOUT",
      details: {
        hint: `It waits at Event_Paid (message), Activity_RenderLabel (workerTask). A cluster answers as exported, so the condition may hold by now: \`pulse inspect ${ORDER}\` reads it again.`,
        data: { until: ["ended"], elapsedMs: 1000, polls: 4 },
      },
    })
  })

  it("names three waits at most in a timeout, none where the cluster shows none", async () => {
    const [wait] = ORDER_INSTANCE.waitingAt
    if (wait === undefined) throw new Error("no wait")
    const many = { ...ORDER_INSTANCE, waitingAt: [wait, wait, wait, wait] }
    const cut = doubted({ kind: "pending", id: ORDER, truncated: true })
    const { failure } = await failureOf(cut, { timeoutMs: 1000, until: [PACK] }, many)
    expect(failure?.details.hint).toMatch(
      /^It waits at (Event_Paid \(message\), ){3}\.\.\.\. A cluster .* may lie in one of the others\.$/,
    )
    const resting = { ...ORDER_INSTANCE, waitingAt: [] }
    const none = await failureOf(PENDING, { timeoutMs: 1000 }, resting)
    expect(none.failure?.details.hint).toMatch(/^A cluster answers as exported/)
  })

  it("shows the requests of a --dry-run with a note on those that follow", async () => {
    const { deps, watched } = waitingOn([HELD])
    const result = await clusterWait(deps, { ...OPTIONS, dryRun: true })
    expect(result).toEqual({
      kind: "dry-run",
      requests: [deps.cluster.versionRequest],
      notes: [FOLLOWING_LOOKS],
    })
    expect(watched).toEqual([])
  })
})

describe("what pulse wait refuses on a cluster", () => {
  const byKey: Selection = { businessKey: "B-1", latest: false, options: ["--until", "ended"] }

  it("says that no process has the activity, and which is close", async () => {
    const found = {
      kind: "elements-unknown",
      unknown: ["Pakc", "Shop"],
      elementIds: ["Pack", "Invoice"],
      bpmnProcessIds: ["order", "label"],
    } as const
    expect(await refusal(settled(found))).toEqual({
      code: "USAGE",
      message: "--until activity:Pakc, activity:Shop: no such element in the BPMN of order, label",
      hint: "Did you mean activity:Pack? Activity ids are the ids of the BPMN elements.",
    })
  })

  it("knows no instance of the id or the business key", async () => {
    expect(await refusal(settled({ kind: "instance-missing", id: ORDER }))).toMatchObject({
      code: "NOT_FOUND",
      message: `The cluster has no process instance ${ORDER}, running or ended`,
    })
    expect(await refusal(settled({ kind: "selection-not-found" }), byKey)).toMatchObject({
      code: "NOT_FOUND",
      message: 'No process instance with business key "B-1"',
    })
  })

  it("names the waits to choose from where several match, and no --latest", async () => {
    const candidates = [{ id: "20" }, { id: "21" }] as never
    const several = { kind: "selection-ambiguous", candidates, more: false } as const
    const { code, hint } = await refusal(settled(several), byKey)
    expect(code).toBe("USAGE")
    expect(hint).toContain("Choose one: pulse wait 20 --until ended, pulse wait 21 --until ended")
    expect(hint).toContain("--process-definition-key")
    expect(hint).not.toContain("--latest")
  })

  it.each<[string, Selection]>([
    ["nothing", { latest: false }],
    ["a process alone", { processDefinitionKey: "order", latest: false }],
    ["the newest of a process", { processDefinitionKey: "order", latest: true }],
    ["the newest of a business key", { businessKey: "B-1", latest: true }],
    ["an id and a business key", { id: ORDER, businessKey: "B-1", latest: false }],
    ["an id no cluster gives", { id: "f81d4fae-7dec-11d0", latest: false }],
  ])("refuses %s before it asks, with --dry-run too", async (_name, selection) => {
    for (const dryRun of [false, true]) {
      const { deps, watched, inspected } = waitingOn([HELD])
      const failure = await rejected(clusterWait(deps, { ...OPTIONS, selection, dryRun }))
      expect(failure).toMatchObject({ code: "USAGE" })
      expect([...watched, ...inspected]).toEqual([])
    }
  })
})
