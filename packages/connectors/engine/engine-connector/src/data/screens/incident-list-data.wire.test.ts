/**
 * The incident list's wire on Camunda 7 (#767, slice A4): over a recording fake engine and the
 * server's SDK wire, what `engine_get_screen` asks for each incident list it takes and what
 * it keeps of the answers. A version's page asks the version's incidents newest first and reads no
 * process; the whole engine's first page reads the definition statistics beside the incidents; a
 * later page starts at its cursor and reads no process; and the copy a calling instance's call
 * activity holds of a called instance's incident is no row, while the version that raised it lists
 * it once (D2: open root incidents). The recorded wires of both dialects are
 * tools/screens.incidents.numbers.test.ts's.
 */

import { afterEach, describe, expect, it } from "vitest"
import type { IncidentListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "../../module.js"
import { ENGINE_GET_SCREEN } from "../../tool-names.js"
import {
  type FakeEngine,
  type RecordedRequest,
  startFakeEngine,
} from "../../tools/test-support/fake-engine.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"

const ORDER = "order:2:d2"
const DISPATCH = "dispatch:1:d1"

const definition = (id: string, key: string, version: number) => ({
  id,
  key,
  name: null,
  version,
  tenantId: null,
  deploymentId: "dep",
  suspended: false,
})

/** The root incident order's version raised at `charge`, and the copy dispatch's caller holds. */
const ROOT = {
  id: "inc-root",
  processDefinitionId: ORDER,
  processInstanceId: "pi-order",
  activityId: "charge",
  incidentType: "failedJob",
  incidentMessage: "card declined",
  incidentTimestamp: "2026-11-30T08:00:00.000+0000",
  causeIncidentId: "inc-root",
  rootCauseIncidentId: "inc-root",
  configuration: "job-1",
}

const COPY = {
  ...ROOT,
  id: "inc-copy",
  processDefinitionId: DISPATCH,
  processInstanceId: "pi-dispatch",
  activityId: "callOrder",
  causeIncidentId: "inc-root",
  incidentTimestamp: "2026-11-30T08:00:01.000+0000",
}

/** The engine's incidents as `GET /incident` filters them, from `firstResult` on. */
function incidents({ query }: RecordedRequest) {
  const rows = [COPY, ROOT].filter(
    ({ processDefinitionId }) =>
      query.processDefinitionId === undefined || processDefinitionId === query.processDefinitionId,
  )
  return { body: rows.slice(Number(query.firstResult ?? 0)) }
}

const STATISTICS = [
  {
    id: ORDER,
    instances: 3,
    failedJobs: 1,
    incidents: [{ incidentType: "failedJob", incidentCount: 1 }],
    definition: definition(ORDER, "order", 2),
  },
  {
    id: DISPATCH,
    instances: 1,
    failedJobs: 0,
    incidents: [],
    definition: definition(DISPATCH, "dispatch", 1),
  },
]

const engines: FakeEngine[] = []

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** The list over a fake engine of the two versions and their incidents, and what it was asked. */
async function boot() {
  const engine = await startFakeEngine(
    {
      "GET /incident": incidents,
      "GET /process-definition": {
        body: [definition(ORDER, "order", 2), definition(DISPATCH, "dispatch", 1)],
      },
      "GET /process-definition/statistics": (request) => ({
        body: request.query.rootIncidents === "true" ? STATISTICS : [],
      }),
    },
    { body: [] },
  )
  engines.push(engine)
  const profiles = { prod: { url: engine.baseUrl, flavor: "operaton" } }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const list = async (args: Record<string, unknown>) =>
    feedPayload<{ data: IncidentListData }>(
      await recording
        .tool(ENGINE_GET_SCREEN)
        .call({ engine: "prod", screen: "incidents", ...args }),
    ).data
  const asked = (path: string) =>
    engine.requests.filter((request) => request.path === path).map(({ query }) => query)
  return { engine, list, asked }
}

const NEWEST_FIRST = { sortBy: "incidentTimestamp", sortOrder: "desc" }

describe("the incident list on the Camunda 7 wire", () => {
  it("asks a version's incidents newest first, keeps its root incident and reads no process", async () => {
    const { list, asked } = await boot()

    const data = await list({ processDefinitionId: ORDER })

    expect(asked("/incident")).toEqual([
      { processDefinitionId: ORDER, ...NEWEST_FIRST, firstResult: "0", maxResults: "52" },
    ])
    expect(asked("/process-definition/statistics")).toEqual([])
    expect(data).toMatchObject({ definitionId: ORDER, processes: null, totals: null, next: null })
    expect(data.rows).toStrictEqual([
      {
        id: "inc-root",
        instanceId: "pi-order",
        definition: { id: ORDER, bpmnProcessId: "order", version: 2 },
        elementId: "charge",
        type: "failedJob",
        message: "card declined",
        createdAt: "2026-11-30T08:00:00.000Z",
        job: { id: "job-1" },
      },
    ])
  })

  it("lists no row of a calling version, whose call activity holds a copy alone", async () => {
    const { list, asked } = await boot()

    const data = await list({ processDefinitionId: DISPATCH })

    expect(asked("/incident")).toEqual([
      { processDefinitionId: DISPATCH, ...NEWEST_FIRST, firstResult: "0", maxResults: "52" },
    ])
    expect(data.rows).toEqual([])
  })

  it("reads the whole engine's incidents and its processes on the first page, the root incident once", async () => {
    const { list, asked } = await boot()

    const data = await list({})

    expect(asked("/incident")).toEqual([{ ...NEWEST_FIRST, firstResult: "0", maxResults: "52" }])
    expect(asked("/process-definition/statistics")).toEqual([{ rootIncidents: "true" }])
    expect(data.rows.map(({ id }) => id)).toEqual(["inc-root"])
    expect(data).not.toHaveProperty("definitionId")
    expect(data.processes).toStrictEqual([
      { bpmnProcessId: "order", latestVersion: 2, running: 3, withIncident: 0, incidents: 1 },
    ])
    expect(data.totals).toStrictEqual({ processes: 1, incidents: 1 })
  })

  it("starts a later page at its cursor and reads no process there", async () => {
    const { list, asked } = await boot()

    const data = await list({ after: "1" })

    expect(asked("/incident")).toEqual([{ ...NEWEST_FIRST, firstResult: "1", maxResults: "52" }])
    expect(asked("/process-definition/statistics")).toEqual([])
    expect(data).toMatchObject({ processes: null, totals: null, next: null })
    expect(data.rows.map(({ id }) => id)).toEqual(["inc-root"])
  })
})
