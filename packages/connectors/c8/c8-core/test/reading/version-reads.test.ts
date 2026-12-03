import { DefinitionId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import { FakeCamundaRest, page, type RestRoute, TOPOLOGY } from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const VERSION = "GET /process-definitions/100"
const RUNNING_WITH_INCIDENT = {
  definitionId: DefinitionId("100"),
  lifecycle: "running",
  withIncident: true,
} as const

const ROUTES: readonly RestRoute[] = [
  TOPOLOGY,
  { route: "POST /incidents/search", answer: page([incident("11")]) },
  { route: VERSION, answer: definition("100", "order", 1) },
  {
    route: "POST /process-instances/search",
    answer: page([], { totalItems: 10000, hasMoreTotalItems: true }),
  },
  {
    route: "POST /process-definitions/statistics/process-instances-by-version",
    answer: page([
      {
        processDefinitionKey: "100",
        activeInstancesWithoutIncidentCount: 20000,
        activeInstancesWithIncidentCount: 12000,
      },
    ]),
  },
]

function runtimeOver(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest(routes)
  const runtime = C8Runtime.over(camunda, {
    wordsOf: (error, kind) => ({ message: `${kind}: ${String(error)}` }),
  })
  const versionReads = () => camunda.requests.filter(({ route }) => route === VERSION)
  return { runtime, versionReads }
}

describe("the C8 runtime", () => {
  test("reads a version by its key once for the incidents it names and the instances it counts", async () => {
    const { runtime, versionReads } = runtimeOver(ROUTES)

    const [incidents, count] = await Promise.all([
      runtime.searchIncidents({}, { limit: 10 }),
      runtime.countInstances(RUNNING_WITH_INCIDENT),
    ])

    expect(incidents.items.map(({ definition: named }) => named.version)).toEqual([1])
    expect(count).toEqual({ count: 12000 })
    expect(versionReads()).toHaveLength(1)
  })

  test("counts a version its incidents named without reading it again", async () => {
    const { runtime, versionReads } = runtimeOver(ROUTES)

    await runtime.searchIncidents({}, { limit: 10 })

    expect(await runtime.countInstances(RUNNING_WITH_INCIDENT)).toEqual({ count: 12000 })
    expect(versionReads()).toHaveLength(1)
  })
})
