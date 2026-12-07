/**
 * `engine_status` on a Camunda 8 cluster (#767, slice B6; owner decisions Q1 and Q2): the module's
 * tool over the engine contract's runtime of a cluster (the kit's fake world, patched per case),
 * as the server registers it beside nothing else. It answers Camunda 7's keys, each from a
 * contract read (each process's jobs without retries among them, #841 J5, and the cluster's open
 * user tasks, U4), what only Camunda 7 reads `null` and named in `unread`, none outside any process;
 * the contract's verdict over the open root incidents of the processes and the newest incidents,
 * grouped by the contract's cause; none, no total and no finding where the cluster lists no process
 * to the server; lower bounds named; and the web app's verdict feed judges alike over the same scan,
 * which a caller of either shares within 30 s.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { DefinitionSummary, ProcessRuntime } from "@miragon/pulse-engine-core"
import { clusterIncident, searchOf, worldRuntime } from "../data/cluster-incidents.test-support.js"
import { ENGINE_SCREEN_VERDICT_DATA, ENGINE_STATUS } from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

/** The kit's world, with the cluster's processes as `definitions` answers them, `patch` over it. */
const listing = (
  definitions: (all: readonly DefinitionSummary[]) => readonly DefinitionSummary[],
  patch: Partial<ProcessRuntime> = {},
) =>
  worldRuntime({
    listDefinitions: () => worldRuntime().listDefinitions().then(definitions),
    ...patch,
  })

afterEach(() => {
  vi.useRealTimers()
})

describe("engine_status on a Camunda 8 cluster", () => {
  it("answers Camunda 7's keys over the kit's world: a warning from its two open root incidents", async () => {
    const status = await clusterServer(() => worldRuntime()).call(ENGINE_STATUS)
    expect(status).toMatchObject({
      engine: { id: "c8" },
      status: "warning",
      rootIncidentsTotal: 2,
      outsideAnyProcess: { count: 0, atLeast: false },
      incidentsTotal: null,
      propagated: null,
      externalTasks: null,
      jobs: null,
      // ORD-1001's and ORD-2001's reviews, one count of the whole cluster (#841 U4).
      tasks: { open: 2 },
      batches: null,
      unread: [
        "incidentsTotal",
        "propagated",
        "externalTasks",
        "jobs",
        "batches",
        "definitions.versions",
      ],
    })
    // A group per cause, each at its process, and its finding, as Camunda 7's are worded.
    const groups = status.incidents as { processDefinitionKey: string; count: number }[]
    expect(
      groups.map(({ processDefinitionKey, count }) => [processDefinitionKey, count]).sort(),
    ).toEqual([
      ["pulse-label", 1],
      ["pulse-order", 1],
    ])
    const findings = status.findings as { severity: string; code: string; message: string }[]
    expect(findings.map(({ severity, code }) => `${severity} ${code}`)).toEqual([
      "warning INCIDENTS",
      "warning INCIDENTS",
    ])
    expect(findings.map(({ message }) => message).join("\n")).toMatch(/ incident at pulse-order\//)
    // Each process's jobs without retries: ORD-1002's charge and the label DSP-3001 called.
    const definitions = status.definitions as { key: string; versions: null; failedJobs: number }[]
    expect(definitions.map(({ key, versions, failedJobs }) => [key, versions, failedJobs])).toEqual(
      [
        ["pulse-order", null, 1],
        ["pulse-label", null, 1],
        ["pulse-dispatch", null, 0],
      ],
    )
    expect(status).not.toHaveProperty("truncated")
    expect(status.statusRule).toMatch(/^critical: >=50 open root incidents .*As exported/)
  })

  it("is critical at the deployment's threshold, and says how many and of which cause", async () => {
    const status = await clusterServer(() => worldRuntime(), 2).call(ENGINE_STATUS)
    expect(status.status).toBe("critical")
    const [first] = status.findings as { code: string; message: string }[]
    expect(first?.code).toBe("INCIDENTS_CRITICAL")
    expect(first?.message).toMatch(
      /^2 open root incidents, 1 of them \S+ at \S+: critical at >=2 open root incidents or >=25 of one cause$/,
    )
  })

  it("judges, counts and finds nothing where the cluster lists no process to the server, never ok or 0", async () => {
    const empty = () =>
      worldRuntime({
        listDefinitions: () => Promise.resolve([]),
        searchIncidents: () => Promise.resolve({ items: [] }),
      })
    const server = clusterServer(empty)
    const status = await server.call(ENGINE_STATUS)
    expect(status).toMatchObject({
      status: null,
      definitions: [],
      rootIncidentsTotal: null,
      tasks: null,
    })
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
    expect(status.unread).toEqual(expect.arrayContaining(["rootIncidentsTotal", "tasks", "jobs"]))
    expect(await server.call(ENGINE_SCREEN_VERDICT_DATA, { engine: "c8" })).toEqual({
      status: null,
    })
    // A named key is not called "not deployed": the server may not read the cluster's processes.
    const named = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })
    expect(named).toMatchObject({ status: null, rootIncidentsTotal: null, findings: [] })
  })

  it("names a lower bound where the cluster stopped counting, and is critical from it", async () => {
    const capped = () =>
      listing((all) =>
        all.map((process) =>
          process.incidents > 0
            ? { ...process, incidents: 10_000, incidentsAtLeast: true }
            : process,
        ),
      )
    const status = await clusterServer(capped).call(ENGINE_STATUS)
    expect(status).toMatchObject({ status: "critical", rootIncidentsAtLeast: true })
    expect((status.findings as { message: string }[])[0]?.message).toMatch(
      /^at least 20000 open root incidents, /,
    )
    const rows = status.definitions as { incidents: number; incidentsAtLeast?: true }[]
    expect(rows.filter(({ incidentsAtLeast }) => incidentsAtLeast === true)).toHaveLength(2)
  })

  it("reads the newest 1,000 incidents, groups them by cause and names the cut", async () => {
    const search = searchOf(1500)
    const many = () =>
      listing(
        (all) =>
          all.map((process) => ({
            ...process,
            incidents: process.latest.bpmnProcessId === "pulse-order" ? 1500 : 0,
          })),
        { searchIncidents: (_, page) => search(page) },
      )
    const status = await clusterServer(many).call(ENGINE_STATUS)
    expect(status.truncated).toEqual(["incidents: 1000 of 1500 loaded"])
    expect(status.status).toBe("critical")
    // Every message of the scan differs only in a number, which the cause's mask drops: one cause.
    expect(status.incidents).toEqual([
      expect.objectContaining({
        processDefinitionKey: "pulse-order",
        activityId: "chargePayment",
        type: "JOB_NO_RETRIES",
        count: 1000,
        lastAt: clusterIncident(0).createdAt,
        firstAt: clusterIncident(999).createdAt,
        processInstanceIds: [0, 1, 2].map((n) => clusterIncident(n).instanceId),
      }),
    ])
  })

  it("reads the named processes alone, each by its BPMN process id, and names a key it lacks", async () => {
    const base = worldRuntime()
    const search = vi.spyOn(base, "searchIncidents")
    const status = await clusterServer(() => base).call(ENGINE_STATUS, {
      processDefinitionKeyIn: ["pulse-order", "pulse-nowhere", " "],
    })
    const keys = (status.definitions as { key: string }[]).map(({ key }) => key)
    expect(keys).toEqual(["pulse-order"])
    expect(status.rootIncidentsTotal).toBe(1)
    // As Camunda 7's: the whole engine's incidents outside any process stand beside no named key.
    expect(status).not.toHaveProperty("outsideAnyProcess")
    expect(search.mock.calls.map(([filter]) => filter)).toEqual([
      { bpmnProcessId: "pulse-order" },
      { bpmnProcessId: "pulse-nowhere" },
    ])
    expect(status.findings).toContainEqual({
      severity: "warning",
      code: "UNKNOWN_KEY",
      message: "process definition key pulse-nowhere is not deployed",
    })
  })

  it("shares its scan and its processes with the web app's verdict, which judges alike", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const base = worldRuntime()
    const search = vi.spyOn(base, "searchIncidents")
    const processes = vi.spyOn(base, "listDefinitions")
    const server = clusterServer(() => base)
    const status = await server.call(ENGINE_STATUS)
    const verdict = await server.call(ENGINE_SCREEN_VERDICT_DATA, { engine: "c8" })
    expect(verdict).toEqual({ status: status.status })
    expect(search).toHaveBeenCalledTimes(1)
    expect(processes).toHaveBeenCalledTimes(1)
  })
})
