import { DefinitionId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import {
  FakeCamundaRest,
  matchingIn,
  page,
  searchOf,
  TOPOLOGY,
  type RestRoute,
} from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const ORDER_1 = definition("100", "order", 1)
const ORDER_2 = definition("200", "order", 2, { state: "DELETED" })
const LABEL_1 = definition("300", "label", 1, { state: "DRAINING" })
const OPEN_INCIDENTS = [
  incident("11", { processDefinitionKey: "100" }),
  incident("31", { processDefinitionKey: "300" }),
  incident("32", { processDefinitionKey: "300" }),
]

type Row = Readonly<Record<string, unknown>>

function definitionSearches(latest: readonly Row[], versions: readonly Row[]): RestRoute[] {
  return [
    {
      route: "POST /process-definitions/search",
      when: (body) => searchOf(body).filter.isLatestVersion === true,
      answer: page(latest),
    },
    { route: "POST /process-definitions/search", answer: matchingIn(versions) },
  ]
}

const VERSIONS_OF = {
  sort: [{ field: "version", order: "DESC" }],
  page: { limit: 500 },
}

function runtimeOver(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest([TOPOLOGY, ...routes])
  const runtime = C8Runtime.over(camunda, {
    wordsOf: (error, kind) => ({ message: `${kind}: ${String(error)}` }),
  })
  const versionSearches = () =>
    camunda
      .bodiesOf("POST /process-definitions/search")
      .filter((body) => !JSON.stringify(body).includes("isLatestVersion"))
  return { runtime, versionSearches }
}

const counted = (processes: Readonly<Record<string, number>>): RestRoute => ({
  route: "POST /incidents/search",
  when: (body) => searchOf(body).page.limit === 0,
  answer: (body: string) => {
    const process = searchOf(body).filter.processDefinitionId as string
    return page([], { totalItems: processes[process] ?? 0 })
  },
})

const statistics = (rows: readonly (readonly [string, number, number])[]): RestRoute => ({
  route: "POST /process-definitions/statistics/process-instances",
  answer: page(
    rows.map(([process, withoutIncident, withIncident]) => ({
      processDefinitionId: process,
      activeInstancesWithoutIncidentCount: withoutIncident,
      activeInstancesWithIncidentCount: withIncident,
    })),
  ),
})

function runtimeWith(routes: readonly RestRoute[]): ProcessRuntime {
  return runtimeOver(routes).runtime
}

describe("a deleted version's open incidents", () => {
  test("count where the search lists them, also where the cluster still marks a deleted version the latest", async () => {
    const runtime = runtimeWith([
      ...definitionSearches([ORDER_2, LABEL_1], [ORDER_2, ORDER_1]),
      statistics([
        ["order", 1, 1],
        ["label", 0, 2],
      ]),
      counted({ order: 1, label: 2 }),
      { route: "POST /incidents/search", answer: page(OPEN_INCIDENTS) },
      { route: "GET /process-definitions/100", answer: ORDER_1 },
      { route: "GET /process-definitions/300", answer: LABEL_1 },
    ])

    const processes = await runtime.listDefinitions()
    const { items } = await runtime.searchIncidents({}, { limit: 50 })

    expect(
      processes.map((row) => [
        row.latest.bpmnProcessId,
        row.latest.version,
        row.running,
        row.withIncident,
        row.incidents,
      ]),
    ).toEqual([
      ["order", 1, 2, 1, 1],
      ["label", 1, 2, 2, 2],
    ])
    expect(
      items.map((item) => [item.id, item.definition.bpmnProcessId, item.definition.version]),
    ).toEqual([
      ["11", "order", 1],
      ["31", "label", 1],
      ["32", "label", 1],
    ])
  })

  test("leave a process out once every version of it in the latest row's tenant is deleted", async () => {
    const runtime = runtimeWith([
      ...definitionSearches(
        [ORDER_2],
        [
          definition("300", "order", 3, { tenantId: "eu" }),
          ORDER_2,
          { ...ORDER_1, state: "DELETED" },
        ],
      ),
      statistics([]),
    ])

    expect(await runtime.listDefinitions()).toEqual([])
  })
})

describe("a process whose latest version was deleted", () => {
  const retired = Array.from({ length: 1_001 }, (_, index) => `p${String(index)}`)

  test("lists the newest version left of each one, a search of their versions per 1,000", async () => {
    const { runtime, versionSearches } = runtimeOver([
      ...definitionSearches(
        retired.map((id, index) => definition(String(2 * index + 2), id, 2, { state: "DELETED" })),
        retired.flatMap((id, index) => [
          definition(String(2 * index + 2), id, 2, { state: "DELETED" }),
          definition(String(2 * index + 1), id, 1),
        ]),
      ),
      statistics([]),
    ])

    const listed = await runtime.listDefinitions()

    expect(listed).toHaveLength(retired.length)
    expect(listed.every((row) => row.latest.version === 1)).toBe(true)
    expect(versionSearches()).toEqual([
      { filter: { processDefinitionId: { $in: retired.slice(0, 1_000) } }, ...VERSIONS_OF },
      { filter: { processDefinitionId: { $in: ["p1000"] } }, ...VERSIONS_OF },
    ])
  })

  test("is called at the newest version left in the caller's tenant, never a deleted one", async () => {
    const calling = (ids: readonly string[]) =>
      ids.map(
        (id) => `<bpmn:callActivity id="${id}"><bpmn:extensionElements>
          <zeebe:calledElement processId="${id}" /></bpmn:extensionElements></bpmn:callActivity>`,
      )
    const gone = definition("500", "gone", 1, { state: "DELETED" })
    const { runtime, versionSearches } = runtimeOver([
      {
        route: "GET /process-definitions/900/xml",
        answer: `<bpmn:definitions xmlns:zeebe="z">${calling(["order", "label", "gone"]).join("")}</bpmn:definitions>`,
      },
      ...definitionSearches(
        [ORDER_2, LABEL_1, gone],
        [definition("400", "order", 3, { tenantId: "eu" }), ORDER_2, ORDER_1, gone],
      ),
    ])

    const calls = await runtime.getCalledProcesses({ id: DefinitionId("900"), tenantId: null })

    expect(calls.map((call) => [call.elementId, call.definition?.id])).toEqual([
      ["order", "100"],
      ["label", "300"],
      ["gone", undefined],
    ])
    expect(versionSearches()).toEqual([
      { filter: { processDefinitionId: { $in: ["order", "gone"] } }, ...VERSIONS_OF },
    ])
  })
})
