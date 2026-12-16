import { BpmnProcessId, DefinitionId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import { ProcessTasks } from "../../src/status/process-tasks.js"
import { processOf } from "../support/status-rows.js"
import {
  CAMUNDA_REVIEW,
  filterIn,
  guardRuntime,
  NO_USER_TASK,
  ORDER,
  statistic,
  version,
} from "../support/task-guard.js"

const EVERYWHERE = { bpmnProcessId: BpmnProcessId(ORDER) }
const NORTH = TenantId("pulse-north")

const VERSIONS = [
  version("order-1", { running: 1 }),
  version("north-3", { tenantId: "pulse-north", version: 3 }),
  version("order-2", { version: 2, running: 1 }),
]

function named(rows = [processOf(ORDER), processOf(ORDER, { tenantId: "pulse-north" })]) {
  return { key: ORDER, rows, incidents: false }
}

describe("the open user tasks of a process a status names", () => {
  test("are what the cluster lists of it in every tenant where the status lists no row of it", async () => {
    const reads = guardRuntime({ count: { count: 2 }, listed: true })

    await expect(
      ProcessTasks.ofNamed({ runtime: reads.runtime }, { ...named([]), incidents: true }),
    ).resolves.toStrictEqual({ count: 2 })
    expect(reads.countOpenTasks.mock.calls).toEqual([[EVERYWHERE]])
    expect(reads.listVersions).not.toHaveBeenCalled()
    expect(reads.getDiagramXml).not.toHaveBeenCalled()
  })

  test.each([
    [true, null],
    [false, { count: 0 }],
  ])(
    "without a row, where none is listed, follow the scanned incident (%s)",
    async (incidents, tasks) => {
      const reads = guardRuntime()

      await expect(
        ProcessTasks.ofNamed({ runtime: reads.runtime }, { ...named([]), incidents }),
      ).resolves.toStrictEqual(tasks)
    },
  )

  test("are counted in each tenant of its rows over its versions there, the newest one's diagram read", async () => {
    const reads = guardRuntime({ count: { count: 1 }, listed: true, versions: VERSIONS })

    await expect(ProcessTasks.ofNamed({ runtime: reads.runtime }, named())).resolves.toStrictEqual({
      count: 2,
    })
    expect(reads.listVersions.mock.calls).toEqual([
      [BpmnProcessId(ORDER), null],
      [BpmnProcessId(ORDER), NORTH],
    ])
    expect(reads.getDiagramXml.mock.calls).toEqual([[DefinitionId("north-3")]])
    expect(reads.countOpenTasks.mock.calls).toEqual([[filterIn(null)], [filterIn("pulse-north")]])
  })

  test("read no diagram where none of its versions runs, and judge each tenant by its rows", async () => {
    const idle = VERSIONS.map((summary) => ({ ...summary, running: 0 }))
    const reads = guardRuntime({ versions: idle })
    const rows = [processOf(ORDER), processOf(ORDER, { tenantId: "pulse-north", incidents: 1 })]

    await expect(ProcessTasks.ofNamed({ runtime: reads.runtime }, named(rows))).resolves.toBeNull()
    await expect(ProcessTasks.ofNamed({ runtime: reads.runtime }, named())).resolves.toEqual({
      count: 0,
    })
    expect(reads.getDiagramXml).not.toHaveBeenCalled()
  })

  test("read a tenant of its rows that lists no version as one whose versions run nothing", async () => {
    const reads = guardRuntime({ count: { count: 2 }, listed: true })

    await expect(ProcessTasks.ofNamed({ runtime: reads.runtime }, named())).resolves.toEqual({
      count: 4,
    })
    expect(reads.getDiagramXml).not.toHaveBeenCalled()
  })

  test("read through a surface's own versions and diagram where it hands them", async () => {
    const reads = guardRuntime({
      versions: VERSIONS,
      statistics: { "order-2": [statistic("review", 1)] },
    })
    const versions = vi.fn(() => Promise.resolve([version("order-2", { version: 2, running: 1 })]))
    const diagram = vi.fn(() => Promise.resolve(CAMUNDA_REVIEW))

    await expect(
      ProcessTasks.ofNamed({ runtime: reads.runtime, versions, diagram }, named()),
    ).resolves.toBeNull()
    expect(versions.mock.calls).toEqual([[ORDER, [null, NORTH]]])
    expect(diagram.mock.calls).toEqual([["order-2"]])
    expect(reads.listVersions).not.toHaveBeenCalled()
    expect(reads.getDiagramXml).not.toHaveBeenCalled()
  })
})

describe("the runtime's own reads of a named process", () => {
  test("list its versions in each tenant newest first", async () => {
    const reads = guardRuntime({ versions: VERSIONS })

    const listed = await ProcessTasks.versionsOver(reads.runtime)(ORDER, [null, NORTH])

    expect(listed.map(({ definition }) => definition.id)).toEqual(["north-3", "order-2", "order-1"])
  })

  test.each([
    ["the diagram", () => Promise.resolve(NO_USER_TASK), NO_USER_TASK],
    ["null where the cluster has none", () => Promise.resolve(undefined), null],
    ["null where the read failed", () => Promise.reject(new Error("unreachable")), null],
  ])("read %s", async (_case, diagram, xml) => {
    const reads = guardRuntime({ diagram })

    await expect(ProcessTasks.diagramOver(reads.runtime)("order-2")).resolves.toBe(xml)
    expect(reads.getDiagramXml.mock.calls).toEqual([[DefinitionId("order-2")]])
  })

  test("judge a diagram whose read failed as one that cannot tell", async () => {
    const versions = [version("order-2", { version: 2, running: 1 })]
    const failing = () => Promise.reject(new Error("unreachable"))
    const reads = guardRuntime({ versions, diagram: failing, count: { count: 1 }, listed: true })

    await expect(
      ProcessTasks.ofNamed({ runtime: reads.runtime }, named([processOf(ORDER)])),
    ).resolves.toEqual({ count: 1 })
    expect(reads.searchOpenTasks).toHaveBeenCalledOnce()
  })
})
