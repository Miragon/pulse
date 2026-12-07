/**
 * The same instance on every surface (D2, #841 M1): what `engine_inspect_process_instance` gives of
 * a Camunda 8 cluster's instance, held to the web app's instance screen the model reads too
 * (`engine_get_screen` `instance`) over the same reads, in the keys of Camunda 7's answer: its head
 * (its state the cluster's word), its waits and where each lies, its root incidents oldest first
 * (each message's first line, a row's), the running instances it called (one level of calls, as the
 * worlds hold), its own variables with their values and the newest 100 steps of its path. The
 * numbers test over c8-core's recorded screen engine and the server's Camunda 8 suite on a real
 * cluster both run it on DSP-3001 and the instance it called.
 */

import { expect } from "vitest"
import type { SeededWorld } from "@miragon/pulse-engine-core/testing"
import type { InstanceScreenData, VariableRowData } from "@miragon/pulse-screens"
import type { ScreenFormData } from "../../data/json-forms.js"
import { ENGINE_GET_SCREEN, ENGINE_INSPECT_PROCESS_INSTANCE } from "../../tool-names.js"
import { truncateMessage } from "../mcp/failure-text.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

type Data = Record<string, unknown>

/** The cluster's word for each state of an instance. */
const WORDS = {
  running: "ACTIVE",
  suspended: "SUSPENDED",
  completed: "COMPLETED",
  terminated: "TERMINATED",
} as const

const firstLine = (text: string) => truncateMessage(text.split(/\r?\n/, 1)[0] ?? "")

const byTimeAndId = (left: Data, right: Data) =>
  String(left.since).localeCompare(String(right.since)) ||
  String(left.id).localeCompare(String(right.id))

/** A variable's value as the screen holds it, where the cluster held it whole. */
const valueOf = ({ valueJson }: VariableRowData): unknown => JSON.parse(valueJson) as unknown

/** The screen's instance in the keys the inspection names it by. */
function asInspected(screen: InstanceScreenData): Data {
  const { instance, calls } = screen
  const { definition } = instance
  const called = calls.flatMap((call) => (call.kind === "instances" ? call.instances : []))
  return {
    id: instance.id,
    businessKey: instance.businessKey,
    definition: [definition.bpmnProcessId, definition.version, definition.name, definition.id],
    state: WORDS[instance.state],
    startTime: instance.startedAt,
    endTime: instance.endedAt,
    parentId: screen.caller?.instanceId,
    waitingAt: screen.waits.map((wait) => ({
      processInstanceId: wait.liesIn?.instanceId,
      activityId: wait.elementId,
      kind: wait.kind,
      since: wait.since,
      incidentId: wait.incidentId,
      retries: wait.retriesLeft,
    })),
    incidents: screen.incidents
      .map((card) => ({
        id: card.rootIncident.id,
        type: card.type,
        activityId: card.elementId,
        processInstanceId: card.liesIn?.instanceId,
        message: firstLine(card.message),
        since: card.createdAt,
      }))
      .sort(byTimeAndId),
    children: called
      .filter(({ state }) => state === "running" || state === "suspended")
      .map(({ id, bpmnProcessId, state }) => ({ id, key: bpmnProcessId, state: WORDS[state] })),
    variables: Object.fromEntries(
      screen.variables
        .filter((row) => row.scopeElementId === undefined && !row.truncated)
        .map((row) => [row.name, valueOf(row)]),
    ),
    timeline: screen.path.slice(-100).map((row) => ({
      activityId: row.elementId,
      startTime: row.startedAt,
      endTime: row.endedAt,
      canceled: row.state === "canceled" ? true : undefined,
    })),
  }
}

const listOf = (value: unknown): Data[] => (Array.isArray(value) ? (value as Data[]) : [])

/** The inspection in the keys the screen is compared by. */
function projected(view: Data): Data {
  const definition = view.definition as Data
  return {
    ...Object.fromEntries(
      ["id", "businessKey", "state", "startTime", "endTime", "parentId"].map((key) => [
        key,
        view[key],
      ]),
    ),
    definition: [definition.key, definition.version, definition.name, definition.id],
    waitingAt: listOf(view.waitingAt).map((wait) => ({
      processInstanceId: wait.processInstanceId,
      activityId: wait.activityId,
      kind: wait.kind,
      since: wait.since,
      incidentId: wait.incidentId,
      retries: wait.retries,
    })),
    incidents: listOf(view.incidents).map(({ id, type, activityId, ...rest }) => ({
      id,
      type,
      activityId,
      processInstanceId: rest.processInstanceId,
      message: rest.message,
      since: rest.since,
    })),
    children: listOf(view.children).map(({ id, key, state }) => ({ id, key, state })),
    variables: view.variables,
    timeline: listOf(view.timeline).map(({ activityId, startTime, endTime, canceled }) => ({
      activityId,
      startTime,
      endTime,
      canceled,
    })),
  }
}

/**
 * The inspection of `instanceId` and its instance screen, read through `read`, held to each other;
 * both, for a caller's further checks.
 */
export async function inspectOfCluster(read: ClusterRead, instanceId: string) {
  const [view, form] = await Promise.all([
    read<Data>(ENGINE_INSPECT_PROCESS_INSTANCE, {
      processInstanceId: instanceId,
      includeVariables: true,
      includeHistory: true,
    }),
    read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "instance", processInstanceId: instanceId }),
  ])
  const screen = form.data as InstanceScreenData
  expect(projected(view)).toEqual(asInspected(screen))
  return { view, screen }
}

/**
 * The inspections the server's Camunda 8 suite reads of the kit's world on a real cluster: DSP-3001
 * and the instance it called, each as its instance screen holds it; DSP-3001 by its business key,
 * which the instance it called carries too where the cluster hands it on, as by its key; the ended
 * ORD-1003 by its business key; pulse-dispatch's most recently started instance, DSP-3001, with
 * `latest`.
 */
export async function inspectsOfCluster(read: ClusterRead, world: SeededWorld): Promise<void> {
  const caller = world.instanceIds["DSP-3001"]
  const { view } = await inspectOfCluster(read, caller)
  const [called] = listOf(view.children)
  expect(called).toMatchObject({ parentId: caller, key: "pulse-label", state: "ACTIVE" })
  await inspectOfCluster(read, String(called?.id))
  const byKey = await read<Data>(ENGINE_INSPECT_PROCESS_INSTANCE, {
    businessKey: "DSP-3001",
    includeVariables: true,
    includeHistory: true,
  })
  expect(byKey).toEqual(view)
  const ended = await read<Data>(ENGINE_INSPECT_PROCESS_INSTANCE, { businessKey: "ORD-1003" })
  expect(ended).toMatchObject({ id: world.instanceIds["ORD-1003"], state: "COMPLETED" })
  expect(ended).not.toHaveProperty("children")
  const latest = await read<Data>(ENGINE_INSPECT_PROCESS_INSTANCE, {
    processDefinitionKey: "pulse-dispatch",
    latest: true,
  })
  expect(latest).toMatchObject({ id: caller, businessKey: "DSP-3001" })
}
