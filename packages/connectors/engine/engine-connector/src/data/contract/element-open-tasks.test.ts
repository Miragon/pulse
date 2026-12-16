/**
 * A cluster's open user tasks per element over its scopes (element-open-tasks.ts, #841 U3): each
 * scope's count of an element that may hold a task and holds a token, summed by Camunda 7's rule
 * (`summed`: the counts added, the older oldest), a lower bound or an unknown oldest where one
 * scope's is, null where one scope's could not be read (decision 13); which elements are read, and
 * which must find a task, by the diagram: a Camunda user task (`zeebe:userTask`), a job-worker one,
 * an element the diagram does not draw, a diagram unread, or an element of a kind that holds no
 * user task (an ad-hoc subprocess, a plain task, a `bpmn2:` diagram's service task); and an element
 * where a version other than the diagram's holds a token, read whatever the diagram draws there
 * (#941). `engine_activity_counts` over the kit's fake engine is
 * tools/activity-counts.cluster-tasks.test.ts's.
 */

import { describe, expect, it } from "vitest"
import {
  BpmnProcessId,
  ElementId,
  type ElementStatistics,
  IsoTimestamp,
  type OpenTask,
  type Page,
  type ProcessRuntime,
  type TaskCount,
  type TaskFilter,
  TenantId,
} from "@miragon/pulse-engine-core"
import { readElementOpenTasks } from "./element-open-tasks.js"
import type { ElementScope } from "./element-scopes.js"

const XML =
  '<bpmn:process id="claims"><bpmn:userTask id="check"><bpmn:extensionElements><zeebe:userTask/>' +
  '</bpmn:extensionElements></bpmn:userTask><bpmn:userTask id="approve"/>' +
  '<bpmn:serviceTask id="pay"/></bpmn:process>'

/** The diagram the counts are summed onto: the version of no tenant's, `xml` its XML. */
const onDiagram = (xml: string | null = XML) => ({ id: "claims:none", xml })

/** An element's statistics in a version: its running tokens and the incidents raised there. */
const at = (elementId: string, active: number, incidents = 0): ElementStatistics => ({
  elementId: ElementId(elementId),
  active,
  incidents,
  incidentsInCalledInstances: 0,
})

/** The claims process in `tenant`, its one version's statistics `statistics`. */
const scopeOf = (tenant: string | null, statistics: ElementStatistics[]): ElementScope => ({
  filter: {
    bpmnProcessId: BpmnProcessId("claims"),
    tenantId: tenant === null ? null : TenantId(tenant),
  },
  versions: [{ id: `claims:${tenant ?? "none"}`, statistics }],
})

/** An answer of a scope at an element: its count, and its search's oldest and whether a part. */
interface Answer {
  readonly count: TaskCount
  readonly oldest?: string
  readonly part?: true
}

/** A runtime answering the task reads by tenant and element, recording what it was asked. */
function runtimeOf(answers: Record<string, Answer>) {
  const asked: string[] = []
  const answer = ({ tenantId, elementId }: TaskFilter) => {
    const key = `${tenantId ?? "none"}/${elementId ?? ""}`
    asked.push(key)
    return answers[key] ?? { count: { count: 0 } }
  }
  const runtime = {
    countOpenTasks: (filter: TaskFilter) => Promise.resolve(answer(filter).count),
    searchOpenTasks: (filter: TaskFilter): Promise<Page<OpenTask>> => {
      const { oldest, part } = answer(filter)
      const items = oldest === undefined ? [] : [{ id: "1", createdAt: IsoTimestamp(oldest) }]
      return Promise.resolve({ items: items as OpenTask[], ...(part ? { part } : {}) })
    },
  } as unknown as ProcessRuntime
  return { runtime, asked }
}

describe("a cluster's open user tasks per element", () => {
  it("sums each tenant's counts, the older oldest, a lower bound and an unknown oldest where one is", async () => {
    const { runtime } = runtimeOf({
      "none/check": { count: { count: 2 }, oldest: "2026-12-01T10:00:00.000Z" },
      "north/check": { count: { count: 1 }, oldest: "2026-11-30T10:00:00.000Z" },
      "none/approve": { count: { count: 3 }, oldest: "2026-12-01T09:00:00.000Z" },
      "north/approve": {
        count: { count: 10_000, atLeast: true },
        oldest: "2026-11-01T09:00:00.000Z",
        part: true,
      },
    })
    const scopes = [
      scopeOf(null, [at("check", 2), at("approve", 3)]),
      scopeOf("north", [at("check", 1), at("approve", 1)]),
    ]

    const tasks = await readElementOpenTasks(runtime, scopes, onDiagram())

    expect(Object.fromEntries(tasks)).toStrictEqual({
      check: { count: 3, oldest: "2026-11-30T10:00:00.000Z" },
      approve: {
        count: 10_003,
        oldest: "2026-12-01T09:00:00.000Z",
        atLeast: true,
        oldestUnknown: true,
      },
    })
  })

  it("reads only an element that may hold a task and holds a token, a running Camunda user task finding one or null", async () => {
    const { runtime, asked } = runtimeOf({})
    const scopes = [
      scopeOf(null, [at("check", 1), at("approve", 1), at("pay", 4), at("gone", 1)]),
      scopeOf("north", [at("check", 0, 1), at("approve", 0)]),
    ]

    const tasks = await readElementOpenTasks(runtime, scopes, onDiagram())

    // The service task is never read, a user task without a token neither; an element only
    // another version draws may be a Camunda user task, so it must find one too.
    expect([...asked].sort()).toEqual(["none/approve", "none/check", "none/gone", "north/check"])
    expect(Object.fromEntries(tasks)).toStrictEqual({
      check: null,
      approve: { count: 0, oldest: null },
      gone: null,
    })
  })

  it("reads no element of another kind the diagram draws: an ad-hoc subprocess, a plain task, any prefix", async () => {
    const { runtime, asked } = runtimeOf({
      "none/check": { count: { count: 2 }, oldest: "2026-12-01T10:00:00.000Z" },
    })
    const agent =
      '<bpmn:process id="claims"><bpmn:adHocSubProcess id="agent"><bpmn:serviceTask id="search"/>' +
      '</bpmn:adHocSubProcess><bpmn:task id="note"/></bpmn:process>'
    const prefixed =
      '<bpmn2:process id="claims"><bpmn2:serviceTask id="pay"/><bpmn2:userTask id="check">' +
      "<bpmn2:extensionElements><zeebe:userTask/></bpmn2:extensionElements></bpmn2:userTask>" +
      '<bpmn2:userTask id="approve"/></bpmn2:process>'

    const inAgent = await readElementOpenTasks(
      runtime,
      [scopeOf(null, [at("agent", 3), at("search", 3), at("note", 1)])],
      onDiagram(agent),
    )
    const inPrefixed = await readElementOpenTasks(
      runtime,
      [scopeOf(null, [at("pay", 5), at("check", 2), at("approve", 1)])],
      onDiagram(prefixed),
    )

    // Each counts 0 without a read, never null: the diagram tells it holds no user task.
    expect(Object.fromEntries(inAgent)).toStrictEqual({})
    expect(Object.fromEntries(inPrefixed)).toStrictEqual({
      check: { count: 2, oldest: "2026-12-01T10:00:00.000Z" },
      approve: { count: 0, oldest: null },
    })
    // The check's count and its oldest, the approve's count: none of the agent's or the pay's.
    expect([...asked].sort()).toEqual(["none/approve", "none/check", "none/check"])
  })

  it("reads an element where another version holds a token, whatever the diagram draws there", async () => {
    const { runtime, asked } = runtimeOf({
      "none/pay": { count: { count: 2 }, oldest: "2026-11-30T10:00:00.000Z" },
    })
    // The older version drew the pay as a user task: a redeploy kept its id, made it a service
    // task, and the diagram tells only its own version's tokens. The north's version is the
    // diagram's number in another tenant, a version of its own.
    const scope: ElementScope = {
      filter: { bpmnProcessId: BpmnProcessId("claims"), tenantId: null },
      versions: [
        { id: "claims:none", statistics: [at("pay", 3)] },
        { id: "claims:older", statistics: [at("pay", 2)] },
      ],
    }

    const tasks = await readElementOpenTasks(
      runtime,
      [scope, scopeOf("north", [at("pay", 0, 1)]), scopeOf("south", [at("pay", 0)])],
      { id: "claims:none", xml: XML },
    )

    expect(Object.fromEntries(tasks)).toStrictEqual({
      pay: { count: 2, oldest: "2026-11-30T10:00:00.000Z" },
    })
    // The count and its oldest, and the north's incident; the south's version holds no token.
    expect([...asked].sort()).toEqual(["none/pay", "none/pay", "north/pay"])
  })

  it("judges such an element by the diagram where it counts none, as the process does: 0, never null", async () => {
    const { runtime } = runtimeOf({})
    const scope: ElementScope = {
      filter: { bpmnProcessId: BpmnProcessId("claims"), tenantId: null },
      versions: [
        { id: "claims:none", statistics: [at("approve", 1)] },
        { id: "claims:older", statistics: [at("pay", 2), at("check", 1)] },
      ],
    }

    const tasks = await readElementOpenTasks(runtime, [scope], onDiagram())

    // The diagram draws the pay no Camunda user task, so a count of none stands; the check it
    // draws one, so a running token there must find a task.
    expect(Object.fromEntries(tasks)).toStrictEqual({
      approve: { count: 0, oldest: null },
      pay: { count: 0, oldest: null },
      check: null,
    })
  })

  it("reads every element holding a token where the diagram is unread, each a Camunda user task", async () => {
    const { runtime } = runtimeOf({
      "none/pay": { count: { count: 1 }, oldest: "2026-12-01T10:00:00.000Z" },
    })

    const tasks = await readElementOpenTasks(
      runtime,
      [scopeOf(null, [at("pay", 1), at("check", 1)])],
      onDiagram(null),
    )

    expect(Object.fromEntries(tasks)).toStrictEqual({
      pay: { count: 1, oldest: "2026-12-01T10:00:00.000Z" },
      check: null,
    })
  })
})
