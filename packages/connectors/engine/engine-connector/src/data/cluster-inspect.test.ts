/**
 * `engine_inspect_process_instance` on a Camunda 8 cluster (#841 M1), the server's tool over the
 * kit's world as a cluster's runtime, patched per case: Camunda 7's selection and its words, read
 * as a cluster reads (11 running and 11 ended candidates, the newest first; with `latest` the 11
 * newest), an id refused before anything is read where the cluster gives no such key, an instance
 * the cluster does not know a NOT_FOUND that says it answers as exported, a failed read the
 * contract's failure, and the incidents shown that lack their texts read, at most 10. The
 * instances an order called, which carry its business id, cluster-inspect.callers.test.ts.
 */

import { describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  type InstanceFilter,
  InstanceId,
  type InstanceSummary,
  IsoTimestamp,
  type PageRequest,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "./cluster-incidents.test-support.js"
import { serverOver } from "./cluster-inspect.test-support.js"

const AS_EXPORTED =
  "A cluster answers as exported: an instance started a moment ago may be found on a later call."

/** The `n`th of `count` instances of order, running or ended, the newest first by start. */
function summaryOf(lifecycle: "running" | "ended", n: number): InstanceSummary {
  return {
    id: InstanceId(String(lifecycle === "running" ? 1000 + n : 2000 + n)),
    definition: {
      id: DefinitionId("2251799813685249"),
      bpmnProcessId: BpmnProcessId("pulse-order"),
      tenantId: null,
      version: 1,
    },
    state: lifecycle === "running" ? "running" : "completed",
    hasIncident: false,
    businessKey: "B-1",
    startedAt: IsoTimestamp(new Date(Date.UTC(2026, 10, 1) - n * 60_000).toISOString()),
  }
}

/** A search of `count` running and `count` ended matches, which records what it was asked. */
function matching(count: number) {
  return vi.fn((filter: InstanceFilter, page: PageRequest) => {
    const lifecycle = filter.lifecycle ?? "running"
    const all = Array.from({ length: count }, (_, n) => summaryOf(lifecycle, n))
    return Promise.resolve({ items: all.slice(0, page.limit) })
  })
}

describe("engine_inspect_process_instance on a cluster: the selection", () => {
  it("takes the one instance a business key matches, ended too, from 11 running and 11 ended candidates", async () => {
    const searchInstances = vi.fn(worldRuntime().searchInstances.bind(worldRuntime()))
    const { inspect } = serverOver({ searchInstances })
    const view = await inspect({ businessKey: "ORD-1003" })
    expect(view).toMatchObject({ id: "fake-ORD-1003", state: "COMPLETED", durationMs: 1000 })
    expect(searchInstances.mock.calls).toEqual([
      [{ businessKey: "ORD-1003", lifecycle: "running" }, { limit: 11 }],
      [{ businessKey: "ORD-1003", lifecycle: "ended" }, { limit: 11 }],
    ])
  })

  it("names the candidates of an ambiguous selection: running before ended, the newest first, the first 10", async () => {
    const searchInstances = matching(11)
    const { inspect } = serverOver({ searchInstances })
    const { error } = await inspect({ businessKey: "B-1", processDefinitionKey: "pulse-order" })
    expect(error).toMatch(
      /^\[AMBIGUOUS_SELECTION\] businessKey "B-1" and processDefinitionKey "pulse-order" match more than 10 process instances: pass one as processInstanceId, or take the most recently started with latest: true\./,
    )
    const listed = JSON.parse(error?.slice(error.indexOf("[{")) ?? "[]") as Array<{ id: string }>
    expect(listed.map(({ id }) => id)).toEqual(Array.from({ length: 10 }, (_, n) => `${1000 + n}`))
    expect(listed[0]).toEqual({
      id: "1000",
      key: "pulse-order",
      version: 1,
      businessKey: "B-1",
      state: "ACTIVE",
      startTime: "2026-11-01T00:00:00.000Z",
    })
    expect(searchInstances.mock.calls.map(([filter]) => filter)).toEqual([
      { businessKey: "B-1", bpmnProcessId: "pulse-order", lifecycle: "running" },
      { businessKey: "B-1", bpmnProcessId: "pulse-order", lifecycle: "ended" },
    ])
  })

  it("lists an ended candidate after the running ones, and an instance that ended between the reads once", async () => {
    const running = summaryOf("running", 0)
    const searchInstances = vi.fn((filter: InstanceFilter) =>
      Promise.resolve({
        items:
          filter.lifecycle === "running"
            ? [running]
            : [summaryOf("ended", 0), { ...running, state: "completed" as const }],
      }),
    )
    const { error } = await serverOver({ searchInstances }).inspect({ businessKey: "B-1" })
    expect(error).toContain(
      "matches 2 process instances: pass one as processInstanceId, narrow with processDefinitionKey",
    )
    const listed = JSON.parse(error?.slice(error.indexOf("[{")) ?? "[]") as Array<{
      id: string
      state: string
    }>
    expect(listed.map(({ id, state }) => [id, state])).toEqual([
      ["1000", "ACTIVE"],
      ["2000", "COMPLETED"],
    ])
  })

  it("takes the most recently started match with latest, from one search of 11", async () => {
    const searchInstances = vi.fn(worldRuntime().searchInstances.bind(worldRuntime()))
    const { inspect } = serverOver({ searchInstances })
    const view = await inspect({ processDefinitionKey: "pulse-dispatch", latest: true })
    expect(view).toMatchObject({ id: "fake-DSP-3001", definition: { key: "pulse-dispatch" } })
    expect(searchInstances.mock.calls).toEqual([
      [{ bpmnProcessId: "pulse-dispatch" }, { limit: 11 }],
    ])
  })

  it("says what it found none of, and that the cluster answers as exported", async () => {
    const { inspect } = serverOver()
    expect(await inspect({ businessKey: "ORD-9999" })).toEqual({
      error: `[NOT_FOUND] No process instance with businessKey "ORD-9999", running or in the history (engine c8). ${AS_EXPORTED}`,
    })
    expect(await inspect({ processDefinitionKey: "pulse-nothing", latest: true })).toEqual({
      error: `[NOT_FOUND] No process instance with processDefinitionKey "pulse-nothing", running or in the history (engine c8). ${AS_EXPORTED}`,
    })
    expect(await inspect({ processInstanceId: "2251799813699999" })).toEqual({
      error: `[NOT_FOUND] Process instance 2251799813699999 does not exist, neither running nor in the history (engine c8). ${AS_EXPORTED}`,
    })
  })

  it("refuses a selection Camunda 7 refuses and an id the cluster gives no instance, before anything is read", async () => {
    const { inspect, built } = serverOver()
    expect(await inspect({})).toEqual({
      error:
        "[INVALID_SELECTION] Select a process instance: processInstanceId, businessKey (optionally with processDefinitionKey) or processDefinitionKey with latest: true.",
    })
    expect(await inspect({ processInstanceId: "1", businessKey: "B-1" })).toEqual({
      error:
        "[INVALID_SELECTION] processInstanceId excludes businessKey, processDefinitionKey and latest.",
    })
    for (const id of ["f81d4fae-7dec-11d0-a765-00a0c91e6bf6", "order:3:1f2", "ORD-1001"]) {
      expect(await inspect({ processInstanceId: id })).toEqual({
        error: `[INVALID_SELECTION] processInstanceId "${id}" is no instance on engine "c8": it takes the instance's numeric processInstanceKey.`,
      })
    }
    expect(built).not.toHaveBeenCalled()
  })
})

describe("engine_inspect_process_instance on a cluster: its reads", () => {
  it("fails with the contract's failure where a read fails", async () => {
    const getInstanceDetail = () =>
      Promise.reject(new RuntimeError("unreachable", "The cluster does not answer."))
    const { inspect } = serverOver({ getInstanceDetail })
    expect(await inspect({ processInstanceId: "2251799813685400" })).toEqual({
      error: "[unreachable] The cluster does not answer.",
    })
  })

  it("reads the texts of the incidents shown whose rows lack them, the oldest 10, and none where they hold them", async () => {
    const world = worldRuntime()
    const detail = await world.getInstanceDetail(InstanceId("fake-ORD-1002"))
    const [incident] = detail?.incidents ?? []
    const incidents = Array.from({ length: 12 }, (_, n) => ({
      ...incident,
      id: `${incident.id}-${String(n).padStart(2, "0")}` as typeof incident.id,
      createdAt: IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 0, 0, n)).toISOString()),
      details: n === 1 ? incident.details : undefined,
    }))
    const getIncidentDetails = vi.fn<ProcessRuntime["getIncidentDetails"]>(() =>
      Promise.resolve({
        kind: "stacktrace" as const,
        text: "x.Failed: charge\nCaused by: x.Read: whole",
        truncated: false,
        rootCause: "Read: whole",
      }),
    )
    const { inspect } = serverOver({
      getInstanceDetail: () => Promise.resolve(detail && { ...detail, incidents }),
      getIncidentDetails,
    })
    const view = await inspect({ processInstanceId: "2251799813685400" })
    expect(getIncidentDetails.mock.calls.map(([id]) => String(id).slice(-2))).toEqual([
      "00",
      "02",
      "03",
      "04",
      "05",
      "06",
      "07",
      "08",
      "09",
    ])
    const shown = view.incidents as Array<{ message: string; rootCause?: string }>
    expect(shown.map(({ rootCause }) => rootCause)).toEqual([
      "Read: whole",
      incident?.details?.rootCause,
      ...Array.from({ length: 8 }, () => "Read: whole"),
    ])
    // The message stays the row's: a text read whole says its root cause and, asked, the rest.
    expect(new Set(shown.map(({ message }) => message))).toEqual(new Set([incident?.message]))
    expect(view.truncated).toEqual(["incidents: 10 of 12 shown"])
  })
})
