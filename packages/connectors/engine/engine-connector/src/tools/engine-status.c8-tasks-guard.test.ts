/**
 * `engine_status` of named processes on a Camunda 8 cluster carries decision 13's guard (#941 call
 * 2), over the kit's world, its review a Camunda user task (`zeebe:userTask`): each named key's open
 * user tasks as `engine_process_stats` counts them (data/contract/process-open-tasks.ts), in the
 * tenants the status's rows name it in; where a Camunda user task runs a token and the cluster lists
 * none of the tenant's tasks (a client without the READ_USER_TASK grant), `tasks` is null and named
 * in `unread`, never a count that leaves them out. A key whose versions run nothing counts what the
 * cluster lists of it in the tenants of its rows, as `engine_process_stats` counts such a tenant
 * (#941, 2026-12-15), and a key it lists no process of what it lists in every tenant: null where
 * none of its Camunda user tasks is listed while an open incident of it shows its instances run.
 * The whole cluster's status keeps its one count of the tasks the cluster lists and reads none of
 * the guard's reads. A key's count stands on its floor of 30 s per engine and key for every caller,
 * unless its diagram read failed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  type DefinitionId,
  type DefinitionSummary,
  type OpenTask,
  type ProcessRuntime,
  RuntimeError,
  type TaskCount,
  type TaskFilter,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "../data/cluster-incidents.test-support.js"
import { ENGINE_STATUS } from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

const REVIEW_TAG = '<bpmn:userTask id="Activity_ReviewOrder" name="Review order">'

/** The world's diagrams, its review a Camunda user task (`zeebe:userTask`). */
const camundaReview = (xml: string | undefined) =>
  xml?.replace(
    REVIEW_TAG,
    `${REVIEW_TAG}<bpmn:extensionElements><zeebe:userTask/></bpmn:extensionElements>`,
  )

/** What the server asked of the tasks: each count's and search's filter, each statistics read. */
interface Asked {
  readonly counted: TaskFilter[]
  readonly searched: TaskFilter[]
  readonly statistics: string[]
  readonly versions: string[]
}

/**
 * How a case answers: a count, a search's rows, a diagram read, the processes listed, a key's
 * versions, in place of the world's.
 */
interface Answers {
  readonly count?: (filter: TaskFilter) => TaskCount
  readonly listed?: readonly OpenTask[]
  readonly diagram?: (read: () => Promise<string | undefined>) => Promise<string | undefined>
  readonly processes?: (rows: readonly DefinitionSummary[]) => readonly DefinitionSummary[]
  readonly versions?: (rows: readonly VersionSummary[]) => readonly VersionSummary[]
}

/** The server over the kit's world, its review a Camunda user task, recording what it asks. */
function guarded(answers: Answers = {}) {
  const asked: Asked = { counted: [], searched: [], statistics: [], versions: [] }
  const runtime = (): ProcessRuntime => {
    const world = worldRuntime()
    return worldRuntime({
      countOpenTasks: (filter) => {
        asked.counted.push(filter)
        const { count } = answers
        return count === undefined ? world.countOpenTasks(filter) : Promise.resolve(count(filter))
      },
      searchOpenTasks: (filter, page) => {
        asked.searched.push(filter)
        const { listed } = answers
        return listed === undefined
          ? world.searchOpenTasks(filter, page)
          : Promise.resolve({ items: listed })
      },
      getElementStatistics: (id) => {
        asked.statistics.push(id)
        return world.getElementStatistics(id)
      },
      listDefinitions: async () => {
        const rows = await world.listDefinitions()
        return answers.processes === undefined ? rows : answers.processes(rows)
      },
      listVersions: async (process, tenant) => {
        asked.versions.push(`${process}@${tenant ?? "none"}`)
        const rows = await world.listVersions(process, tenant)
        return answers.versions === undefined ? rows : answers.versions(rows)
      },
      getDiagramXml: async (id: DefinitionId) => {
        const read = () => world.getDiagramXml(id)
        return camundaReview(await (answers.diagram === undefined ? read() : answers.diagram(read)))
      },
    })
  }
  return { asked, server: clusterServer(runtime) }
}

/** pulse-order's process in its tenant, as the cluster is asked. */
const ORDER_TASKS = { bpmnProcessId: "pulse-order", tenantId: null }

/** pulse-order's process in every tenant, as the cluster is asked of a key it lists no row of. */
const ORDER_EVERYWHERE = { bpmnProcessId: "pulse-order" }

/** Versions as statistics that read no instance count them: none running, none with incident. */
const idle = (rows: readonly VersionSummary[]) =>
  rows.map((row) => ({ ...row, running: 0, withIncident: 0, incidents: 0 }))

/** A client without the READ_USER_TASK grant: a job-worker task counted, no Camunda one listed. */
const UNGRANTED: Answers = { count: () => ({ count: 1 }), listed: [] }

/** A client that reads no definition of pulse-order, its instances, incidents and tasks still. */
const UNLISTED: Answers = {
  processes: (rows) => rows.filter(({ latest }) => latest.bpmnProcessId !== "pulse-order"),
}

describe("engine_status of named processes guards their open user tasks", () => {
  it("counts a key as engine_process_stats does where the cluster lists one of its tasks", async () => {
    const { asked, server } = guarded()

    const status = await server.call(ENGINE_STATUS, {
      processDefinitionKeyIn: ["pulse-order", "pulse-dispatch", "pulse-nowhere"],
    })

    // ORD-1001's and ORD-2001's reviews; pulse-dispatch's diagram draws no user task, so it reads
    // no count, and pulse-nowhere, which the cluster lacks, counts the none it lists.
    expect(status.tasks).toStrictEqual({ open: 2 })
    expect(status.unread).not.toContain("tasks")
    expect(asked.counted).toHaveLength(2)
    expect(asked.counted).toEqual(
      expect.arrayContaining([ORDER_TASKS, { bpmnProcessId: "pulse-nowhere" }]),
    )
    expect(asked.searched).toEqual([ORDER_TASKS])
    expect(asked.statistics).toEqual([])
  })

  it("counts what the cluster lists of a key it lists no process of, never 0 unread", async () => {
    const { asked, server } = guarded(UNLISTED)

    const status = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })

    // The status knows pulse-order by its charge's incident; the cluster lists both reviews.
    expect(status).toMatchObject({ status: "warning", definitions: [], tasks: { open: 2 } })
    expect(status.unread).not.toContain("tasks")
    expect(asked.counted).toEqual([ORDER_EVERYWHERE])
    expect(asked.searched).toEqual([ORDER_EVERYWHERE])
    expect(asked.versions).toEqual([])
  })

  it("says null where it lists no process of a key whose incident shows it runs and none of its tasks is listed", async () => {
    const { asked, server } = guarded({ ...UNLISTED, count: () => ({ count: 0 }), listed: [] })

    const status = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })

    expect(status).toMatchObject({ status: "warning", definitions: [], tasks: null })
    expect((status.unread as string[]).filter((path) => path === "tasks")).toEqual(["tasks"])
    expect(asked.counted).toEqual([ORDER_EVERYWHERE])
    expect(asked.statistics).toEqual([])
  })

  it("counts what the cluster lists of a key whose versions run nothing in the tenant of its row, without its diagram", async () => {
    let diagrams = 0
    const { asked, server } = guarded({
      versions: idle,
      diagram: (read) => {
        diagrams += 1
        return read()
      },
    })

    const status = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })

    // A client whose statistics read no instance still has both reviews listed, counted as
    // engine_process_stats counts a tenant whose versions run nothing.
    expect(status.tasks).toStrictEqual({ open: 2 })
    expect(asked.counted).toEqual([ORDER_TASKS])
    expect(asked.searched).toEqual([ORDER_TASKS])
    expect(diagrams).toBe(0)
  })

  it("says null where a key's versions run nothing, its row shows an incident and none of its tasks is listed", async () => {
    const { asked, server } = guarded({ versions: idle, count: () => ({ count: 0 }), listed: [] })

    const status = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })

    // pulse-order's row shows the charge's incident, which the status scanned.
    expect(status).toMatchObject({ status: "warning", tasks: null })
    expect((status.unread as string[]).filter((path) => path === "tasks")).toEqual(["tasks"])
    expect(asked.counted).toEqual([ORDER_TASKS])
    expect(asked.statistics).toEqual([])
  })

  it("says null, named in unread, where a Camunda user task runs and the cluster lists none", async () => {
    const { asked, server } = guarded(UNGRANTED)

    const status = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })

    expect(status).toMatchObject({ status: "warning", tasks: null })
    expect((status.unread as string[]).filter((path) => path === "tasks")).toEqual(["tasks"])
    expect(asked.searched).toEqual([ORDER_TASKS])
    expect(asked.statistics.length).toBeGreaterThan(0)
  })

  it("keeps the whole cluster's one count of what it lists, without the guard's reads", async () => {
    const { asked, server } = guarded(UNGRANTED)

    const status = await server.call(ENGINE_STATUS)

    expect(status.tasks).toStrictEqual({ open: 1 })
    expect(status.unread).not.toContain("tasks")
    expect(asked.counted).toEqual([{}])
    expect(asked.searched).toEqual([])
    expect(asked.statistics).toEqual([])
    expect(asked.versions).toEqual([])
  })

  it("keeps a key's count 30 s for every caller, and one whose diagram failed for no one", async () => {
    let diagramFails = true
    const { asked, server } = guarded({
      diagram: (read) =>
        diagramFails
          ? Promise.reject(new RuntimeError("unreachable", "The diagram read failed."))
          : read(),
    })
    const named = { processDefinitionKeyIn: ["pulse-order"] }

    // The diagram unread, the guard judges as on one that cannot tell: the cluster lists a task.
    expect((await server.call(ENGINE_STATUS, named)).tasks).toStrictEqual({ open: 2 })
    diagramFails = false
    await server.call(ENGINE_STATUS, named)
    expect(asked.counted).toEqual([ORDER_TASKS, ORDER_TASKS])

    vi.setSystemTime(new Date("2026-11-30T12:00:20Z"))
    expect((await server.call(ENGINE_STATUS, named)).tasks).toStrictEqual({ open: 2 })
    expect(asked.counted).toEqual([ORDER_TASKS, ORDER_TASKS])
  })

  it("leaves them null but not unread where a key's count failed", async () => {
    const { server } = guarded({
      count: () => {
        throw new RuntimeError("unreachable", "The task count failed.")
      },
    })

    const status = await server.call(ENGINE_STATUS, { processDefinitionKeyIn: ["pulse-order"] })

    expect(status).toMatchObject({ status: "warning", tasks: null })
    expect(status.unread).not.toContain("tasks")
  })
})
