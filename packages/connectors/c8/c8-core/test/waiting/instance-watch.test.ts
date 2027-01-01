import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import type { InstanceWatch } from "../../src/waiting/instance-watch.js"
import type { WatchCondition } from "../../src/waiting/watch-outcome.js"
import { instance } from "../support/selection-cluster.js"
import { definition, ORDER, WatchedCluster } from "../support/watched-cluster.js"

const ENDED: WatchCondition = { kind: "ended" }
const INCIDENT: WatchCondition = { kind: "incident" }
const PACK: WatchCondition = { kind: "activity", id: "Pack" }
const SHIP: WatchCondition = { kind: "activity", id: "Ship" }
const COMPLETED = { ...ORDER, state: "completed" as const }
const FAILED = { ...ORDER, hasIncident: true }

const kindsAt = async (cluster: WatchedCluster, watch: InstanceWatch, times: readonly number[]) => {
  const looks: string[] = []
  for (const at of times) {
    cluster.at = at
    const { settled, outcome } = await watch.look()
    looks.push(`${at} ${outcome.kind}${settled ? "!" : ""}`)
  }
  return looks
}

describe("InstanceWatch", () => {
  it("is pending while the instance runs, in one request a look", async () => {
    const cluster = new WatchedCluster()
    const watch = cluster.watch({ until: [ENDED] })
    expect(await watch.look()).toStrictEqual({
      settled: false,
      outcome: { kind: "pending", id: "10", truncated: false },
    })
    expect(cluster.asked).toStrictEqual(['instances {"instanceIds":["10"],"limit":1}'])
  })

  it.each(["completed", "terminated"] as const)("holds ended at once, %s", async (state) => {
    const cluster = new WatchedCluster({ instances: [{ ...ORDER, state, hasIncident: true }] })
    expect(await cluster.watch({ until: [INCIDENT, ENDED] }).look()).toStrictEqual({
      settled: true,
      outcome: { kind: "held", id: "10", until: ENDED },
    })
  })

  it("waits on for a suspended instance", async () => {
    const cluster = new WatchedCluster({ instances: [{ ...ORDER, state: "suspended" }] })
    expect((await cluster.watch({ until: [ENDED] }).look()).outcome.kind).toBe("pending")
  })

  it("holds an activity at once, with an incident open and on an ended instance too", async () => {
    const cluster = new WatchedCluster({ instances: [FAILED], reached: ["Ship"] })
    const held = { settled: true, outcome: { kind: "held", id: "10", until: SHIP } }
    expect(await cluster.watch({ until: [PACK, SHIP] }).look()).toStrictEqual(held)
    expect(cluster.asked[1]).toBe("reached 10 Pack,Ship")
    cluster.show({ instances: [COMPLETED], reached: ["Ship"] })
    expect(await cluster.watch({ until: [SHIP, ENDED] }).look()).toStrictEqual(held)
  })

  it("settles an incident once it was shown for 10 s without a break", async () => {
    const cluster = new WatchedCluster({ instances: [FAILED] })
    const watch = cluster.watch({ until: [ENDED] })
    expect(await kindsAt(cluster, watch, [0, 9_999])).toStrictEqual(["0 incident", "9999 incident"])
    cluster.show({})
    expect(await kindsAt(cluster, watch, [10_500])).toStrictEqual(["10500 pending"])
    cluster.show({ instances: [FAILED] })
    expect(await kindsAt(cluster, watch, [11_000, 20_999, 21_000])).toStrictEqual([
      "11000 incident",
      "20999 incident",
      "21000 incident!",
    ])
  })

  it("counts the 10 s of an end anew where an incident showed before it", async () => {
    const cluster = new WatchedCluster({ instances: [FAILED] })
    const watch = cluster.watch({ until: [PACK] })
    expect(await kindsAt(cluster, watch, [0, 8_000])).toStrictEqual(["0 incident", "8000 incident"])
    cluster.show({ instances: [COMPLETED] })
    expect(await kindsAt(cluster, watch, [8_500, 18_499, 18_500])).toStrictEqual([
      "8500 ended",
      "18499 ended",
      "18500 ended!",
    ])
  })

  it("holds the incident asked for after the same 10 s, and passes over one not asked for", async () => {
    const cluster = new WatchedCluster({ instances: [FAILED] })
    const wanted = cluster.watch({ until: [ENDED, INCIDENT], failOnIncident: false })
    expect(await kindsAt(cluster, wanted, [0, 10_000])).toStrictEqual(["0 held", "10000 held!"])
    expect((await wanted.look()).outcome).toStrictEqual({ kind: "held", id: "10", until: INCIDENT })
    const passed = cluster.watch({ until: [ENDED], failOnIncident: false })
    expect(await kindsAt(cluster, passed, [0, 10_000])).toStrictEqual([
      "0 pending",
      "10000 pending",
    ])
  })

  it("settles an end before the activity after 10 s, and at once where only an incident was asked for", async () => {
    const cluster = new WatchedCluster({ instances: [COMPLETED], truncated: true })
    const activity = cluster.watch({ until: [PACK] })
    expect(await kindsAt(cluster, activity, [5, 10_004, 10_005])).toStrictEqual([
      "5 ended",
      "10004 ended",
      "10005 ended!",
    ])
    expect((await activity.look()).outcome).toStrictEqual({
      kind: "ended",
      id: "10",
      state: "COMPLETED",
      truncated: true,
    })
    cluster.show({ instances: [{ ...ORDER, state: "terminated" }] })
    expect((await activity.look()).outcome).toMatchObject({ kind: "ended", state: "TERMINATED" })
    expect(await cluster.watch({ until: [INCIDENT] }).look()).toMatchObject({
      settled: true,
      outcome: { kind: "ended", truncated: false },
    })
  })

  it("settles that an id is unknown after 10 s, and follows one that shows before", async () => {
    const cluster = new WatchedCluster({})
    const unknown = cluster.watch({ until: [ENDED] })
    expect(await kindsAt(cluster, unknown, [0, 10_000])).toStrictEqual([
      "0 instance-missing",
      "10000 instance-missing!",
    ])
    const late = cluster.watch({ until: [ENDED] })
    expect(await kindsAt(cluster, late, [0])).toStrictEqual(["0 instance-missing"])
    cluster.show({})
    expect(await kindsAt(cluster, late, [10_000])).toStrictEqual(["10000 pending"])
  })

  it("selects once by the filters, and keeps what it selected", async () => {
    const cluster = new WatchedCluster({})
    const watch = cluster.watch({ instance: { businessKey: "B-1" }, until: [ENDED] })
    expect(await kindsAt(cluster, watch, [0, 9_000])).toStrictEqual([
      "0 selection-not-found",
      "9000 selection-not-found",
    ])
    cluster.show({})
    expect(await kindsAt(cluster, watch, [9_500])).toStrictEqual(["9500 pending"])
    cluster.show({ instances: [COMPLETED, instance(11, "order", 1)] })
    expect(await kindsAt(cluster, watch, [9_600])).toStrictEqual(["9600 held!"])
  })

  it("settles at once that several instances match", async () => {
    const cluster = new WatchedCluster({ instances: [ORDER, instance(11, "order", 1)] })
    const watch = cluster.watch({ instance: { businessKey: "B-1" }, until: [ENDED] })
    expect(await watch.look()).toMatchObject({
      settled: true,
      outcome: { kind: "selection-ambiguous", candidates: [{ id: "11" }, { id: "10" }] },
    })
  })
})

describe("InstanceWatch and a match another instance called", () => {
  const CALLED = { ...instance(11, "label", 1, { caller: 10 }), state: "completed" as const }
  const ask = { instance: { businessKey: "B-1" }, until: [ENDED] }

  it("follows the order, though the label it called ended and showed first", async () => {
    const cluster = new WatchedCluster({ instances: [CALLED] })
    const watch = cluster.watch(ask)
    expect(await watch.look()).toMatchObject({
      settled: false,
      outcome: { kind: "held", id: "11" },
    })
    cluster.at = 9_999
    cluster.show({ instances: [CALLED, ORDER] })
    expect(await watch.look()).toMatchObject({ outcome: { kind: "pending", id: "10" } })
    cluster.at = 30_000
    cluster.show({ instances: [CALLED, COMPLETED] })
    expect(await watch.look()).toMatchObject({ settled: true, outcome: { id: "10" } })
  })

  it("follows the called one once its caller stayed unknown for 10 s without a break", async () => {
    const cluster = new WatchedCluster({ instances: [CALLED] })
    const watch = cluster.watch(ask)
    expect(await kindsAt(cluster, watch, [0, 9_999])).toStrictEqual(["0 held", "9999 held"])
    cluster.show({ instances: [] })
    expect(await kindsAt(cluster, watch, [10_000])).toStrictEqual(["10000 selection-not-found"])
    cluster.show({ instances: [CALLED] })
    expect(await kindsAt(cluster, watch, [11_000, 20_999, 21_000])).toStrictEqual([
      "11000 held",
      "20999 held",
      "21000 held!",
    ])
  })

  it("names an unknown activity only once the instance is sure", async () => {
    const until = [{ kind: "activity", id: "Pakc" }] as const
    const cluster = new WatchedCluster({ instances: [CALLED] })
    cluster.diagrams.set(CALLED.definition.id, '<process id="label"><task id="Pack"/></process>')
    const watch = cluster.watch({ ...ask, until })
    expect(await kindsAt(cluster, watch, [0])).toStrictEqual(["0 ended"])
    cluster.show({ instances: [] })
    expect(await kindsAt(cluster, watch, [250])).toStrictEqual(["250 selection-not-found"])
    cluster.show({ instances: [CALLED] })
    expect(await kindsAt(cluster, watch, [500, 10_100, 12_100])).toStrictEqual([
      "500 ended",
      "10100 ended",
      "12100 elements-unknown!",
    ])
  })

  it("counts the 10 s of an end anew for the order that took its place", async () => {
    const cluster = new WatchedCluster({ instances: [CALLED] })
    const watch = cluster.watch({ ...ask, until: [PACK] })
    expect(await kindsAt(cluster, watch, [0, 8_000])).toStrictEqual(["0 ended", "8000 ended"])
    cluster.show({ instances: [CALLED, COMPLETED] })
    expect(await kindsAt(cluster, watch, [9_000, 18_999, 19_000])).toStrictEqual([
      "9000 ended",
      "18999 ended",
      "19000 ended!",
    ])
  })

  it("settles that several match once their callers stayed unknown for 10 s", async () => {
    const cluster = new WatchedCluster({ instances: [CALLED, { ...CALLED, id: InstanceId("12") }] })
    expect(await kindsAt(cluster, cluster.watch(ask), [0, 9_999, 10_000])).toStrictEqual([
      "0 selection-ambiguous",
      "9999 selection-ambiguous",
      "10000 selection-ambiguous!",
    ])
  })
})

describe("InstanceWatch and an activity no process has", () => {
  const order = '<process id="order"><task id="Pack"/><callActivity id="Call"/></process>'

  it("names it once the instance was shown for 10 s, and looks once", async () => {
    const cluster = new WatchedCluster()
    cluster.diagrams.set("1", '<process id="order"><task id="Pack"/></process>')
    const watch = cluster.watch({ until: [PACK, SHIP, ENDED] })
    expect(await kindsAt(cluster, watch, [3, 10_002])).toStrictEqual(["3 pending", "10002 pending"])
    expect(cluster.asked).not.toContain("diagram 1")
    cluster.at = 10_003
    expect(await watch.look()).toStrictEqual({
      settled: true,
      outcome: {
        kind: "elements-unknown",
        id: "10",
        unknown: ["Ship"],
        elementIds: ["order", "Pack"],
        bpmnProcessIds: ["order"],
      },
    })
    expect(await kindsAt(cluster, watch, [10_004])).toStrictEqual(["10004 pending"])
  })

  it("knows the versions of the instances called so far", async () => {
    const cluster = new WatchedCluster({ instances: [ORDER], called: [definition("2", "label")] })
    cluster.diagrams.set("1", '<process id="order"/>')
    cluster.diagrams.set("2", '<process id="label"><task id="Pack"/></process>')
    const watch = cluster.watch({ until: [PACK] })
    expect(await kindsAt(cluster, watch, [0, 10_000])).toStrictEqual(["0 pending", "10000 pending"])
    expect(cluster.asked.slice(-4)).toStrictEqual(["diagram 1", "calls 1", "diagram 2", "calls 2"])
  })

  it("does not look where the tree was cut, where it cannot tell, or without an activity", async () => {
    const cluster = new WatchedCluster({ instances: [ORDER], truncated: true })
    const cut = cluster.watch({ until: [SHIP] })
    expect(await kindsAt(cluster, cut, [0, 10_000])).toStrictEqual(["0 pending", "10000 pending"])
    const none = cluster.watch({ until: [ENDED] })
    expect(await kindsAt(cluster, none, [0, 10_000])).toStrictEqual(["0 pending", "10000 pending"])
    expect(cluster.asked).not.toContain("diagram 1")
    cluster.show({})
    cluster.diagrams.set("1", order)
    const unsure = cluster.watch({ until: [SHIP] })
    expect(await kindsAt(cluster, unsure, [0, 10_000])).toStrictEqual([
      "0 pending",
      "10000 pending",
    ])
    expect(cluster.asked).toContain("diagram 1")
  })
})
