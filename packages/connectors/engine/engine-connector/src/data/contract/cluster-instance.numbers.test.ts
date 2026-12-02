/**
 * The same numbers on every surface (D2): the cockpit's instance and its history on a Camunda 8
 * cluster (#767, slice C5) show what the web app's instance screen and the model's
 * (`engine_get_screen` `instance`) show of the instance over the same reads. c8-core's recorded
 * screen engine (`C8_SCREEN_ENGINE`, recorded from the kit's world on a cluster) served on loopback
 * and read over the server's own wire: DSP-3001, which waits at its call activity for the root
 * incident of the instance it called, and that instance, with its caller. The instance's incidents
 * are the screen's root incidents, each where the screen places it (an incident in a called
 * instance at the call activity that called it, its cause there); its head, its waits (each with
 * what it waits for, since when and its retries left), its open user tasks, its variables of its
 * own scope with their values, where it runs and where an incident lies are the screen's; its
 * history is the screen's head and path, the newest steps, counted whole. A list the cluster cut is
 * a lower bound on both: where the cluster counts more of the tree's incidents than it hands over,
 * the screen names the incidents cut and the instance counts them at least. A cut path, wait list
 * or variable list needs more steps, called instances or variables than a recording holds, and a
 * value cut off a longer value: cluster-history.test.ts and cluster-instance.test.ts hold those
 * over the fake runtime.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import type { InstanceScreenData, VariableRowData, WaitRowData } from "@miragon/pulse-screens"
import type { ScreenFormData } from "../json-forms.js"
import type { InstanceScreenFeedData } from "../screens/instance-screen-data.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_HISTORY_TIMELINE_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
} from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  bootRecorded,
  RECORDED_C8,
  recordedEngines,
} from "../../tools/test-support/recorded-screens.js"
import {
  HISTORY_PAGE_SIZE,
  type HistoryTimelineData,
  type InstanceDetailData,
} from "../../view-models.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_SCREEN_ENGINE.asOf) })
})

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

/** The instance screens the recording expects: DSP-3001, and the instance it called. */
const EXPECTED = C8_SCREEN_ENGINE.expected as Record<
  "instance" | "calledInstance",
  InstanceScreenData
>

const INSTANCES = [
  ["DSP-3001", EXPECTED.instance.instance.id],
  ["the instance DSP-3001 called", EXPECTED.calledInstance.instance.id],
] as const

/** What each surface shows of `instanceId`, over the recording's answers changed by `answers`. */
async function surfaces(
  instanceId: string,
  answers?: (recording: readonly RecordedAnswer[]) => readonly RecordedAnswer[],
) {
  const { engine, call } = await bootRecorded(RECORDED_C8, answers)
  const ids = { processInstanceId: instanceId }
  const [instance, history, screen, form] = await Promise.all([
    call(ENGINE_INSTANCE_DETAIL_DATA, ids).then(feedPayload<InstanceDetailData>),
    call(ENGINE_HISTORY_TIMELINE_DATA, ids).then(feedPayload<HistoryTimelineData>),
    call(ENGINE_SCREEN_INSTANCE_DATA, { instance: instanceId }).then(
      feedPayload<InstanceScreenFeedData>,
    ),
    call(ENGINE_GET_SCREEN, { screen: "instance", ...ids }).then(feedPayload<ScreenFormData>),
  ])
  expect(engine.unanswered).toEqual([])
  return { instance, history, screen, form: form.data as InstanceScreenData }
}

/** The call activity of `screen` that called `instanceId`. */
const callOf = (screen: InstanceScreenData, instanceId: string) =>
  screen.calls.find(
    (call) => call.kind === "instances" && call.instances.some(({ id }) => id === instanceId),
  )?.elementId ?? null

/** Each root incident of `screen` where the cockpit's instance places it, with its cause. */
function incidentsOf(screen: InstanceScreenData) {
  return screen.incidents.map((card) => ({
    id: card.rootIncident.id,
    incidentType: card.type,
    incidentTimestamp: card.createdAt,
    activityId: card.liesIn === null ? card.elementId : callOf(screen, card.liesIn.instanceId),
    cause: [card.elementId, card.liesIn?.instanceId ?? screen.instance.id],
  }))
}

const incidentsShown = ({ incidents }: InstanceDetailData) =>
  incidents.map((row) => ({
    id: row.id,
    incidentType: row.incidentType,
    incidentTimestamp: row.incidentTimestamp,
    activityId: row.activityId,
    cause: [
      row.rootCause?.activityId ?? row.activityId,
      row.rootCause?.processInstanceId ?? row.processInstanceId,
    ],
  }))

/** A wait of the screen as the cockpit's instance shows it: what for, since when, its retries. */
const waitShown = (wait: WaitRowData) => ({
  elementId: wait.elementId,
  elementName: wait.elementName ?? null,
  kind: wait.kind,
  since: wait.since ?? null,
  dueAt: wait.dueAt ?? null,
  assignee: wait.assignee ?? null,
  detail: wait.taskType ?? wait.messageName ?? wait.signalName ?? wait.description ?? null,
  retriesLeft: wait.retriesLeft ?? null,
  calledInstanceId: wait.liesIn?.instanceId ?? null,
})

/** A variable's value as the screen holds it: its JSON, or its text where it is none (cut off). */
function valueShown({ valueJson }: VariableRowData): unknown {
  try {
    return JSON.parse(valueJson)
  } catch {
    return valueJson
  }
}

/** The elements where an incident of `screen` lies: its own, and its calls' marked for one. */
const incidentElements = (screen: InstanceScreenData) =>
  new Set([
    ...screen.incidents.filter(({ liesIn }) => liesIn === null).map(({ elementId }) => elementId),
    ...screen.markers
      .filter(({ kind }) => kind === "incidentInCalledInstance")
      .map(({ elementId }) => elementId),
  ])

describe("the cockpit's instance on the recorded cluster: the web app's instance screen's numbers", () => {
  it.each(INSTANCES)("%s", async (_name, instanceId) => {
    const { instance, screen, form } = await surfaces(instanceId)
    // The model's form is the web app's screen without what only the web app reads beside it.
    const besides = new Set(["webApp", "causes"])
    expect(form).toEqual(
      Object.fromEntries(Object.entries(screen).filter(([key]) => !besides.has(key))),
    )
    const head = screen.instance
    expect(instance.instance).toEqual({
      id: head.id,
      definitionId: head.definition.id,
      businessKey: head.businessKey ?? null,
      suspended: head.state === "suspended",
      ended: head.state === "completed" || head.state === "terminated",
    })
    expect(instance).toMatchObject({
      processDefinitionName: head.definition.name ?? null,
      definitionKey: head.definition.bpmnProcessId,
      definitionVersion: head.definition.version,
      startTime: head.startedAt ?? null,
      callerInstanceId: screen.caller?.instanceId ?? null,
      incidentCount: screen.incidents.length,
      diagramDefinitionId: head.definition.id,
      activityTree: null,
    })
    expect(incidentsShown(instance)).toEqual(incidentsOf(screen))
    expect(new Set(instance.incidentActivityIds)).toEqual(incidentElements(screen))
    const active = screen.path.filter(({ state }) => state === "active")
    expect(new Set(instance.activeActivityIds)).toEqual(new Set(active.map((row) => row.elementId)))
    expect(instance.waits).toEqual(screen.waits.map(waitShown))
    const ownTasks = screen.waits.filter(({ kind, liesIn }) => kind === "userTask" && !liesIn)
    expect(instance.openTaskCount).toBe(ownTasks.length)
    const ownVariables = screen.variables.filter((row) => row.scopeElementId === undefined)
    expect(
      Object.entries(instance.variables ?? {})
        .map(([name, { value, truncated }]) => [name, value, truncated === true])
        .sort(),
    ).toEqual(ownVariables.map((row) => [row.name, valueShown(row), row.truncated]).sort())
    for (const flag of ["incidentCountAtLeast", "openTaskCountAtLeast", "variablesCut"]) {
      expect(instance).not.toHaveProperty(flag)
    }
  })

  it("counts DSP-3001's incident in the instance it called at the call activity that called it", async () => {
    const { instance } = await surfaces(EXPECTED.instance.instance.id)
    const [incident] = EXPECTED.instance.incidents
    expect(instance.incidentCount).toBe(1)
    expect(instance.incidents[0]).toMatchObject({
      id: incident?.rootIncident.id,
      activityId: EXPECTED.instance.calls[0]?.elementId,
      rootCause: {
        activityId: incident?.elementId,
        processInstanceId: incident?.liesIn?.instanceId,
      },
    })
  })
})

/** The history's word for each state of the screen's instance: the cluster's. */
const STATE_WORDS = {
  running: "ACTIVE",
  suspended: "SUSPENDED",
  completed: "COMPLETED",
  terminated: "TERMINATED",
} as const

/** The milliseconds the screen's instance ran, where it ended; else none. */
const ranFor = ({ startedAt, endedAt }: InstanceScreenData["instance"]) =>
  startedAt === undefined || endedAt === undefined
    ? null
    : Date.parse(endedAt) - Date.parse(startedAt)

describe("the cockpit's history on the recorded cluster: the web app's instance screen's path", () => {
  it.each(INSTANCES)("%s", async (_name, instanceId) => {
    const { instance, history, screen } = await surfaces(instanceId)
    const steps = screen.path.slice(-HISTORY_PAGE_SIZE)
    const head = screen.instance
    expect(history).toMatchObject({
      totalActivities: screen.path.length,
      newestSteps: true,
      processInstance: {
        id: head.id,
        businessKey: head.businessKey ?? null,
        processDefinitionKey: head.definition.bpmnProcessId,
        processDefinitionName: head.definition.name ?? null,
        startTime: head.startedAt ?? null,
        endTime: head.endedAt ?? null,
        durationInMillis: ranFor(head),
        state: STATE_WORDS[head.state],
      },
    })
    expect(history).not.toHaveProperty("totalActivitiesAtLeast")
    expect(
      history.activities.map((step) => [
        step.activityId,
        step.startTime,
        step.endTime,
        step.durationInMillis,
        step.canceled,
      ]),
    ).toEqual(
      steps.map((row) => [
        row.elementId,
        row.startedAt,
        row.endedAt ?? null,
        row.durationMs ?? null,
        row.state === "canceled",
      ]),
    )
    expect(new Set(history.incidentActivityIds)).toEqual(new Set(instance.incidentActivityIds))
  })
})

/** The tree's incident search answered with one incident more counted than it hands over. */
const incidentsCut = (answers: readonly RecordedAnswer[]): RecordedAnswer[] =>
  answers.map((recorded) => {
    const filter = (recorded.body as { filter?: { processInstanceKey?: unknown } } | undefined)
      ?.filter
    const tree = typeof filter?.processInstanceKey === "object"
    if (recorded.path !== "/v2/incidents/search" || !tree || !("answer" in recorded)) {
      return recorded
    }
    const answer = recorded.answer as { items: unknown[]; page: Record<string, unknown> }
    return {
      ...recorded,
      answer: { ...answer, page: { ...answer.page, totalItems: answer.items.length + 1 } },
    }
  })

describe("a lower bound on the recorded cluster: the cut the instance screen names", () => {
  it.each(INSTANCES)(
    "%s: the incidents the cluster counts beyond those it hands over, at least as many",
    async (_name, instanceId) => {
      const { instance, screen } = await surfaces(instanceId, incidentsCut)
      expect(screen.cut).toEqual(["incidents"])
      expect(instance).toMatchObject({
        incidentCount: screen.incidents.length,
        incidentCountAtLeast: true,
      })
      expect(instance).not.toHaveProperty("openTaskCountAtLeast")
    },
  )
})
