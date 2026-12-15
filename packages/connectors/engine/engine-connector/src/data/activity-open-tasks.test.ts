import { afterEach, describe, expect, it } from "vitest"
import {
  clientFor,
  startFakeEngine,
  type FakeEngine,
  type FakeRoutes,
  type RecordedRequest,
} from "../tools/test-support/fake-engine.js"
import type { ActivityStatisticsData } from "../view-models.js"
import { buildActivityCountsData } from "./activity-counts-data.js"
import { buildActivityStatisticsData } from "./activity-statistics-data.js"

// The open user tasks' one rule on Camunda 7 (activity-open-tasks.ts), which engine_activity_counts
// and the process flow's "Running" count by (#941): where it reads a count, both show the engine's
// number, never a 0 the diagram guessed. The latest diagram tells only its own version's tokens: an
// older version may draw another type under the same id (bpmn-js keeps the id when it changes a
// task's type). A token a root incident holds at a user task may wait at an open task too (a custom
// incident raised there). The diagram draws every flow node of any prefix (a `bpmn2:` one too), a
// plain task and a transaction among them, so a token there that no user task holds is read by no
// count, and the element stands in the diagram (`inDiagram`).

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

const KEY = "claim"
const V1 = "claim:1:c1"
const V2 = "claim:2:c2"

const diagram = (review: "userTask" | "serviceTask") =>
  `<definitions><process id="claim"><${review} id="review" name="Review"/>` +
  '<serviceTask id="pay" name="Pay"/></process></definitions>'

const version = (id: string, n: number) => ({ id, key: KEY, name: "Claim", version: n })

interface World {
  /** The versions deployed, newest first. */
  readonly versions: readonly ReturnType<typeof version>[]
  /** Each version's diagram, by its id. */
  readonly xml: Readonly<Record<string, string>>
  /** Each version's element statistics, by its id. */
  readonly statistics: Readonly<Record<string, readonly object[]>>
  /** The open tasks the engine holds per element of the key's runs. */
  readonly tasks: Readonly<Record<string, number>>
}

function routesOf(world: World): FakeRoutes {
  const routes: FakeRoutes = {
    "GET /process-definition": (r: RecordedRequest) => ({
      body: r.query.latestVersion ? world.versions.slice(0, 1) : world.versions,
    }),
    "GET /task/count": (r: RecordedRequest) => ({
      body: { count: world.tasks[r.query.taskDefinitionKey ?? ""] ?? 0 },
    }),
  }
  for (const { id } of world.versions) {
    routes[`GET /process-definition/${id}/statistics`] = { body: world.statistics[id] ?? [] }
    routes[`GET /process-definition/${id}/xml`] = { body: { id, bpmn20Xml: world.xml[id] } }
  }
  return routes
}

/** Each row's figures by its element: running, root incidents and open user tasks. */
const figuresOf = (
  rows: readonly { activityId: string; running: number; incidents: number; openTasks: unknown }[],
) =>
  Object.fromEntries(
    rows.map(({ activityId, running, incidents, openTasks }) => [
      activityId,
      [running, incidents, openTasks],
    ]),
  )

/** Running's and the tool's figures on `world`, and the counts of open tasks each sent. */
async function bothOn(world: World) {
  const engine = await startFakeEngine(routesOf(world), { body: [] })
  engines.push(engine)
  const client = clientFor(engine)
  const sent = () =>
    engine.requests
      .filter((r) => r.path === "/task/count")
      .map((r) => r.query.taskDefinitionKey)
      .sort()
  const running = (await buildActivityStatisticsData(client, {
    processDefinitionKey: KEY,
    source: "runtime",
  })) as ActivityStatisticsData
  const flowSent = sent()
  const tool = await buildActivityCountsData(client, "fake", { processDefinitionKey: KEY })
  return {
    flow: figuresOf(running.activities),
    tool: figuresOf(tool.activities),
    flowSent,
    toolSent: sent().slice(flowSent.length),
    inDiagram: Object.fromEntries(tool.activities.map((row) => [row.activityId, row.inDiagram])),
  }
}

const failedJob = (count: number) => [{ incidentType: "failedJob", incidentCount: count }]

describe("the open user tasks' rule on Camunda 7, the tool and Running alike", () => {
  it("counts an element where an older version's tokens lie, whose type the latest diagram cannot tell", async () => {
    // v1 drew `review` as a user task, v2 as a service task: v1's two instances wait at its tasks.
    const world: World = {
      versions: [version(V2, 2), version(V1, 1)],
      xml: { [V2]: diagram("serviceTask"), [V1]: diagram("userTask") },
      statistics: {
        [V1]: [{ id: "review", instances: 2, failedJobs: 0, incidents: [] }],
        [V2]: [{ id: "pay", instances: 1, failedJobs: 0, incidents: [] }],
      },
      tasks: { review: 2 },
    }

    const { flow, tool, flowSent, toolSent } = await bothOn(world)

    expect(flow).toEqual({ review: [2, 0, 2], pay: [1, 0, 0] })
    expect(tool).toEqual(flow)
    // `pay` holds v2's token alone, which v2's diagram tells: a service task, none read.
    expect(flowSent).toEqual(["review"])
    expect(toolSent).toEqual(["review"])
  })

  it("reads no element of another kind a bpmn2: diagram draws: a service task, a plain task, a transaction", async () => {
    // A modeler that writes the `bpmn2:` prefix; the plain task holds its token before an
    // asynchronous continuation, the transaction its scope's.
    const xml =
      '<bpmn2:definitions><bpmn2:process id="claim"><bpmn2:userTask id="review" name="Review"/>' +
      '<bpmn2:serviceTask id="pay" name="Pay"/><bpmn2:task id="note" name="Note"/>' +
      '<bpmn2:transaction id="book" name="Book"/></bpmn2:process></bpmn2:definitions>'
    const world: World = {
      versions: [version(V2, 2)],
      xml: { [V2]: xml },
      statistics: {
        [V2]: ["review", "pay", "note", "book"].map((id) => ({
          id,
          instances: 1,
          failedJobs: 0,
          incidents: [],
        })),
      },
      tasks: { review: 1 },
    }

    const { flow, tool, flowSent, toolSent, inDiagram } = await bothOn(world)

    expect(flow).toEqual({
      review: [1, 0, 1],
      pay: [1, 0, 0],
      note: [1, 0, 0],
      book: [1, 0, 0],
    })
    expect(tool).toEqual(flow)
    expect(flowSent).toEqual(["review"])
    expect(toolSent).toEqual(["review"])
    expect(inDiagram).toEqual({ review: true, pay: true, note: true, book: true })
  })

  it("counts a user task whose every token a root incident holds, and no service task's", async () => {
    // A custom incident raised at the task leaves it open; a failed job at `pay` holds no task.
    const world: World = {
      versions: [version(V2, 2)],
      xml: { [V2]: diagram("userTask") },
      statistics: {
        [V2]: [
          {
            id: "review",
            instances: 1,
            failedJobs: 0,
            incidents: [{ incidentType: "custom", incidentCount: 1 }],
          },
          { id: "pay", instances: 1, failedJobs: 1, incidents: failedJob(1) },
        ],
      },
      tasks: { review: 1 },
    }

    const { flow, tool, flowSent, toolSent } = await bothOn(world)

    expect(flow).toEqual({ review: [0, 1, 1], pay: [0, 1, 0] })
    expect(tool).toEqual(flow)
    expect(flowSent).toEqual(["review"])
    expect(toolSent).toEqual(["review"])
  })
})
