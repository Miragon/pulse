/**
 * The model's lists as screens on a real engine (#767, slices A3 and A4), the checks both engine
 * suites run on their seeded world through the model tool `engine_get_screen`
 * (c7-runtime.engine.test.ts on Operaton and CIB seven, c8-runtime.engine.test.ts on a Camunda 8
 * cluster): a version's instance list and the search give the kit world's numbers, as the web
 * app's feeds do over the same world; the whole engine's list names each row's version and counts
 * what the engine screen counts, read at the same moment; its element and business key narrow it
 * across every process, and a list by the business key of DSP-3001 marks the instance it called
 * where that instance carries the key too (a cluster hands a called instance its caller's business
 * id, Camunda 7 none, so there the list holds DSP-3001 alone). The incident list holds the world's
 * root incidents, newest first, each naming its version, beside the processes the world holds one
 * at with the world's counts, which no other read on the list's floor answers for it; a version's
 * holds its own, and the calling version none, though on Camunda 7 its call activity holds a copy.
 * A process's lists span its versions in its tenant, the one its key names alone without a tenant
 * (#767, B7): pulse-order's instances of both versions, its one root incident. The job list
 * (#841, M6) holds the world's two jobs without retries, the kit world's figures, each naming its
 * instance, its version and its element, and every open job counts at least them; a version's and
 * a process's hold pulse-order's one, the process in the tenant its key names (none). The incident
 * list narrowed by each of its filters (#841, M5) is the whole list's rows that hold the filter
 * (incident-filters.test-support.ts). The task list (#841, U6) holds the world's two reviews,
 * ORD-1001's and ORD-2001's, the oldest first, among the engine's and the process's at the review
 * in the tenant its key names; an instance's holds its review alone, a version's at the review its
 * instance's.
 * The suites' other cases may start or end instances around a check (those that raise an incident
 * end their instances), so the whole engine's instance checks compare with reads of the same
 * moment and look for the world's instances among the rows.
 */

import type { z } from "zod"
import { WORLD_ELEMENT, WORLD_PROCESS, type SeededWorld } from "@miragon/pulse-engine-core/testing"
import type {
  EngineInstanceListData,
  EngineScreenData,
  FindScreenData,
  IncidentListData,
  InstanceListData,
  JobListData,
  TaskListData,
} from "@miragon/pulse-screens"
import {
  type IncidentListFiguresData,
  ScreenFigures,
  WORLD_SCREENS,
} from "@miragon/pulse-screens/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { expect } from "vitest"
import type { ScreenFormData } from "../../data/json-forms.js"
import { engineModule } from "../../module.js"
import { ENGINE_GET_SCREEN } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import { holdIncidentFilters, readIncidentFilters } from "./incident-filters.test-support.js"
import {
  INCIDENT_LIST_FORM,
  JOB_LIST_FORM,
  PROCESS_INSTANCE_LIST_FORM,
  TASK_LIST_FORM,
} from "../../tools/test-support/screen-forms.js"

/** `engine_get_screen` on the suite's engine: its decoded result for `args`. */
export type ScreenRead = (args: Record<string, unknown>) => Promise<ScreenFormData>

/** `engine_get_screen` of the module's plugin over the one engine `profile` names, as configured. */
export function screenToolAt(profile: Record<string, unknown>): ScreenRead {
  const recording = recordingModuleServer()
  const profiles = { conformance: profile }
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const tool = recording.tool(ENGINE_GET_SCREEN)
  return async (args) =>
    feedPayload<ScreenFormData>(
      await tool.call((tool.config.inputSchema as z.ZodObject).parse(args)),
    )
}

interface ScreenListContext {
  readonly screen: ScreenRead
  readonly world: SeededWorld
}

type ScreenListCheck = (context: ScreenListContext) => Promise<void>

/** The form of `kind` that `args` read, failing on another kind. */
async function formOf<Data>(
  screen: ScreenRead,
  kind: ScreenFormData["screen"],
  args: Record<string, unknown>,
): Promise<Data> {
  const result = await screen({ screen: kind, ...args })
  expect(result.screen).toBe(kind)
  return result.data as Data
}

const list = (screen: ScreenRead, args: Record<string, unknown>) =>
  formOf<EngineInstanceListData>(screen, "instances", args)

/** A version's list and the search: the kit world's numbers, as the feeds give them. */
const versionAndSearch: ScreenListCheck = async ({ screen, world }) => {
  const version = await formOf<InstanceListData>(screen, "instances", {
    processDefinitionId: world.definitionIds["order@1"],
    scope: "all",
  })
  expect(version.definitionId).toBe(world.definitionIds["order@1"])
  expect(ScreenFigures.instanceList(version)).toEqual(
    ScreenFigures.instanceList(WORLD_SCREENS.instanceList),
  )
  const found = await formOf<FindScreenData>(screen, "find", { text: "ORD-1003" })
  expect(ScreenFigures.find(found)).toEqual(ScreenFigures.find(WORLD_SCREENS.find))
}

/** The whole engine: each row's version, the engine screen's counts, the world's instances. */
const wholeEngine: ScreenListCheck = async ({ screen, world }) => {
  const running = await list(screen, { scope: "running" })
  const engine = await formOf<EngineScreenData>(screen, "engine", {})
  expect(running).not.toHaveProperty("definitionId")
  expect(running.counts).toMatchObject({
    running: engine.totals.running,
    withIncident: engine.totals.withIncident,
  })
  const versions = new Set(Object.values(world.definitionIds).map(String))
  for (const row of running.rows) expect(versions).toContain(row.definition.id)
  if (running.next === null) {
    const ids = running.rows.map(({ id }) => id)
    for (const alias of ["ORD-1001", "ORD-1002", "ORD-2001", "DSP-3001"] as const) {
      expect(ids).toContain(world.instanceIds[alias])
    }
  }
}

/** The element and the business key narrow the whole engine across every process and version. */
const narrowed: ScreenListCheck = async ({ screen, world }) => {
  const atReview = await list(screen, {
    scope: "running",
    activityId: WORLD_ELEMENT.reviewOrder,
  })
  expect(atReview.rows.map(({ definition }) => definition.bpmnProcessId)).toEqual(
    atReview.rows.map(() => WORLD_PROCESS.order),
  )
  const byId = new Map(atReview.rows.map((row) => [row.id, row.definition.id]))
  expect(byId.get(world.instanceIds["ORD-1001"])).toBe(world.definitionIds["order@1"])
  expect(byId.get(world.instanceIds["ORD-2001"])).toBe(world.definitionIds["order@2"])
  const byKey = await list(screen, { scope: "all", businessKey: "ORD-1002" })
  expect(byKey.rows.map(({ id, definition }) => [id, definition.id])).toEqual([
    [world.instanceIds["ORD-1002"], world.definitionIds["order@1"]],
  ])
  expect(byKey.counts).toMatchObject({ running: 1, withIncident: 1, ended: 0 })
  const dispatch = await list(screen, { scope: "all", businessKey: "DSP-3001" })
  const roots = dispatch.rows.filter((row) => row.called !== true)
  const called = dispatch.rows.filter((row) => row.called === true)
  expect(roots.map(({ id, definition }) => [id, definition.bpmnProcessId])).toEqual([
    [world.instanceIds["DSP-3001"], WORLD_PROCESS.dispatch],
  ])
  expect(called.map(({ definition }) => definition.bpmnProcessId)).toEqual(
    called.map(() => WORLD_PROCESS.label),
  )
  expect(called.length).toBeLessThanOrEqual(1)
  expect(dispatch.counts).toMatchObject({ all: dispatch.rows.length })
}

const incidents = (screen: ScreenRead, args: Record<string, unknown>) =>
  formOf<IncidentListData>(screen, "incidents", args)

/** Each process of an incident list's figures with its incidents alone, in the list's order. */
const incidentCounts = ({ processes }: IncidentListFiguresData) =>
  processes?.map(([bpmnProcessId, , , , count, atLeast]) => [bpmnProcessId, count, atLeast])

/**
 * The whole engine's incidents: the world's, newest first, beside the processes the world holds
 * one at, each with the world's count, and their sum. The counts are held to the world's figures,
 * never to an engine screen read on the same floor, which would give the list's own numbers back.
 */
const engineIncidents: ScreenListCheck = async ({ screen, world }) => {
  const list = await incidents(screen, {})
  const figures = ScreenFigures.incidentList(list)
  const expected = ScreenFigures.incidentList(WORLD_SCREENS.incidentList)
  expect(list).not.toHaveProperty("definitionId")
  expect(incidentCounts(figures)).toEqual(incidentCounts(expected))
  expect([figures.totals, figures.rows, figures.more]).toEqual([
    expected.totals,
    expected.rows,
    expected.more,
  ])
  const times = list.rows.map(({ createdAt }) => Date.parse(createdAt))
  expect(times).toEqual([...times].sort((left, right) => right - left))
  const versions = new Set(Object.values(world.definitionIds).map(String))
  for (const row of list.rows) expect(versions).toContain(row.definition.id)
  expect(list.rows.map(({ definition }) => definition.bpmnProcessId)).not.toContain(
    WORLD_PROCESS.dispatch,
  )
  expect(list.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        instanceId: world.instanceIds["ORD-1002"],
        elementId: WORLD_ELEMENT.chargePayment,
      }),
      expect.objectContaining({
        elementId: WORLD_ELEMENT.renderLabel,
        definition: expect.objectContaining({ id: world.definitionIds["label@1"] }) as unknown,
      }),
    ]),
  )
}

/** A version's incidents: its own root incident; the calling version's copy is none. */
const versionIncidents: ScreenListCheck = async ({ screen, world }) => {
  const order = await incidents(screen, { processDefinitionId: world.definitionIds["order@1"] })
  expect(order).toMatchObject({
    definitionId: world.definitionIds["order@1"],
    processes: null,
    totals: null,
    next: null,
  })
  expect(order.rows.map(({ instanceId, elementId }) => [instanceId, elementId])).toEqual([
    [world.instanceIds["ORD-1002"], WORLD_ELEMENT.chargePayment],
  ])
  const dispatch = await incidents(screen, {
    processDefinitionId: world.definitionIds["dispatch@1"],
  })
  expect(dispatch.rows).toEqual([])
}

/**
 * A process across its versions: the order's world instances of both versions, its one incident,
 * each list the strict JSON form of its kind.
 */
const processLists: ScreenListCheck = async ({ screen, world }) => {
  const process = { processDefinitionKey: WORLD_PROCESS.order }
  const running = await screen({ screen: "instances", scope: "running", ...process })
  const failing = await incidents(screen, process)
  if (running.screen !== "instances") throw new Error(`not an instance list: ${running.screen}`)
  const list = PROCESS_INSTANCE_LIST_FORM.parse(running.data)
  expect(INCIDENT_LIST_FORM.parse(failing)).toStrictEqual(failing)
  expect(list.process).toStrictEqual({ bpmnProcessId: WORLD_PROCESS.order })
  expect(list.counts?.withIncident).toBe(1)
  const versionOf = new Map(list.rows.map(({ id, definition }) => [id, definition.id]))
  expect(
    (["ORD-1001", "ORD-1002", "ORD-2001"] as const).map((key) =>
      versionOf.get(world.instanceIds[key]),
    ),
  ).toEqual([
    world.definitionIds["order@1"],
    world.definitionIds["order@1"],
    world.definitionIds["order@2"],
  ])
  expect(failing).toMatchObject({
    process: { bpmnProcessId: WORLD_PROCESS.order },
    processes: null,
  })
  expect(failing.rows.map(({ instanceId, elementId }) => [instanceId, elementId])).toEqual([
    [world.instanceIds["ORD-1002"], WORLD_ELEMENT.chargePayment],
  ])
}

const jobs = async (screen: ScreenRead, args: Record<string, unknown>) =>
  JOB_LIST_FORM.parse(await formOf<JobListData>(screen, "jobs", args))

/** The instances and elements of a job list's rows, in its order. */
const placesOf = ({ rows }: JobListData) => rows.map((row) => [row.instanceId, row.elementId])

/**
 * The jobs without retries: the world's two, its figures, ORD-1002's at its charge among them, and
 * every open job counts at least them; a version's and a process's hold that one alone.
 */
const jobLists: ScreenListCheck = async ({ screen, world }) => {
  const failed = await jobs(screen, { failedOnly: true })
  const figures = ScreenFigures.jobList(failed)
  const expected = ScreenFigures.jobList(WORLD_SCREENS.jobList)
  expect([figures.segment, figures.rows, figures.more]).toEqual([
    expected.segment,
    expected.rows,
    expected.more,
  ])
  expect(failed.counts.withoutRetries).toBe(2)
  expect(failed.counts.all).toBeGreaterThanOrEqual(2)
  const charge = [world.instanceIds["ORD-1002"], WORLD_ELEMENT.chargePayment]
  expect(placesOf(failed)).toContainEqual(charge)
  const version = await jobs(screen, {
    processDefinitionId: world.definitionIds["order@1"],
    failedOnly: true,
  })
  expect(version.scope).toStrictEqual({ definitionId: world.definitionIds["order@1"] })
  expect(placesOf(version)).toEqual([charge])
  const process = await jobs(screen, {
    processDefinitionKey: WORLD_PROCESS.order,
    failedOnly: true,
  })
  expect(process.scope).toStrictEqual({ bpmnProcessId: WORLD_PROCESS.order, tenantId: null })
  expect(placesOf(process)).toEqual([charge])
}

const tasks = async (screen: ScreenRead, args: Record<string, unknown>) =>
  TASK_LIST_FORM.parse(await formOf<TaskListData>(screen, "tasks", args))

/** The instances and elements of a task list's rows, in its order. */
const waitingOf = ({ rows }: TaskListData) => rows.map((row) => [row.instanceId, row.elementId])

/**
 * The open user tasks: the world's two reviews among the engine's, the oldest first, and among the
 * process's at the review in the tenant its key names; an instance's holds its review alone, a
 * version's at the review its instance's. The suites' other cases may start instances that wait
 * there, so the lists hold the world's tasks among their rows and count at least them.
 */
const taskLists: ScreenListCheck = async ({ screen, world }) => {
  const review = (key: "ORD-1001" | "ORD-2001") => [
    world.instanceIds[key],
    WORLD_ELEMENT.reviewOrder,
  ]
  const both = expect.arrayContaining([review("ORD-1001"), review("ORD-2001")]) as unknown
  const whole = await tasks(screen, {})
  expect(waitingOf(whole)).toEqual(both)
  expect(whole.totals.openTasks).toBeGreaterThanOrEqual(2)
  const created = whole.rows.map(({ createdAt }) => createdAt)
  expect([...created].sort()).toEqual(created)
  const atReview = { activityId: WORLD_ELEMENT.reviewOrder }
  const process = await tasks(screen, { processDefinitionKey: WORLD_PROCESS.order, ...atReview })
  expect(process.scope).toStrictEqual({
    bpmnProcessId: WORLD_PROCESS.order,
    tenantId: null,
    elementId: WORLD_ELEMENT.reviewOrder,
  })
  expect(waitingOf(process)).toEqual(both)
  const instance = await tasks(screen, { processInstanceId: world.instanceIds["ORD-1001"] })
  expect(waitingOf(instance)).toEqual([review("ORD-1001")])
  const version = await tasks(screen, {
    processDefinitionId: world.definitionIds["order@2"],
    ...atReview,
  })
  expect(waitingOf(version)).toContainEqual(review("ORD-2001"))
}

export const SCREEN_LIST_CHECKS: readonly (readonly [string, ScreenListCheck])[] = [
  [
    "screens: engine_get_screen lists a version's instances and finds one, the kit world's numbers",
    versionAndSearch,
  ],
  [
    "screens: engine_get_screen lists the whole engine, each row its version, the engine screen's counts",
    wholeEngine,
  ],
  [
    "screens: engine_get_screen narrows the whole engine by an element and a business key, marking the instances a caller called",
    narrowed,
  ],
  [
    "screens: engine_get_screen lists the whole engine's root incidents beside the processes that hold them",
    engineIncidents,
  ],
  [
    "screens: engine_get_screen lists a version's root incidents, none of a calling version's copy",
    versionIncidents,
  ],
  [
    "screens: engine_get_screen lists a process's instances and root incidents across its versions, in its tenant",
    processLists,
  ],
  [
    "screens: engine_get_screen lists the world's jobs without retries, of the engine, a version and a process",
    jobLists,
  ],
  [
    "screens: engine_get_screen narrows the incident list by instance, element, type and time to the whole list's rows that hold the filter",
    async ({ screen }) => holdIncidentFilters(await readIncidentFilters(screen)),
  ],
  [
    "screens: engine_get_screen lists the world's open user tasks, of the engine, a process, an instance and a version",
    taskLists,
  ],
]
