import { BpmnProcessId, DefinitionId, ElementId, InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { InstanceSearch } from "../../src/reading/instance-search.js"
import {
  clientWith,
  type FakeCamundaRest,
  page,
  problem,
  type RestRoute,
} from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const READS_OF_100 = (camunda: FakeCamundaRest) =>
  camunda.requests.filter(({ route }) => route === "GET /process-definitions/100")

function readerWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, instances: new InstanceSearch(client, new DefinitionRefsCache(client)) }
}

const STATISTICS = "POST /process-definitions/statistics/process-instances"
const BY_VERSIONS = "POST /process-definitions/statistics/process-instances-by-version"
const FULL_PAGE = Array.from({ length: 500 }, (_, index) => ({
  processDefinitionId: "order",
  processDefinitionKey: String(index + 1),
  activeInstancesWithoutIncidentCount: 1,
  activeInstancesWithIncidentCount: 0,
}))

describe("the instance counts", () => {
  const CAPPED = page([], { totalItems: 10000, hasMoreTotalItems: true })
  const BY_VERSION = {
    route: "POST /process-definitions/statistics/process-instances-by-version",
    answer: page([
      {
        processDefinitionKey: "100",
        activeInstancesWithoutIncidentCount: 20000,
        activeInstancesWithIncidentCount: 5,
      },
      {
        processDefinitionKey: "200",
        activeInstancesWithoutIncidentCount: 7,
        activeInstancesWithIncidentCount: 1,
      },
    ]),
  }

  test("are exact below the cap", async () => {
    const { instances } = readerWith([
      { route: "POST /process-instances/search", answer: page([], { totalItems: 12 }) },
    ])

    expect(await instances.count({})).toEqual({ count: 12 })
  })

  test.each([
    [{ bpmnProcessId: BpmnProcessId("order"), lifecycle: "running" }, 20013],
    [{ bpmnProcessId: BpmnProcessId("order"), lifecycle: "running", withIncident: true }, 6],
    [{ bpmnProcessId: BpmnProcessId("order"), lifecycle: "running", withIncident: false }, 20007],
    [{ bpmnProcessId: BpmnProcessId("order"), lifecycle: "running", variables: [] }, 20013],
  ] as const)("read %o exactly from the statistics above the cap", async (filter, count) => {
    const { instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      BY_VERSION,
    ])

    expect(await instances.count(filter)).toEqual({ count })
  })

  test("of one version read that version's row", async () => {
    const { instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      { route: "GET /process-definitions/100", answer: definition("100", "order", 1) },
      BY_VERSION,
    ])

    expect(
      await instances.count({ definitionId: DefinitionId("100"), lifecycle: "running" }),
    ).toEqual({ count: 20005 })
  })

  const RUNNING_OF_100 = { definitionId: DefinitionId("100"), lifecycle: "running" } as const
  const WITH_INCIDENT = { ...RUNNING_OF_100, withIncident: true }
  const WITHOUT_INCIDENT = { ...RUNNING_OF_100, withIncident: false }

  test.each([
    [
      "at once",
      (instances: InstanceSearch) =>
        Promise.all([instances.count(WITH_INCIDENT), instances.count(WITHOUT_INCIDENT)]),
    ],
    [
      "one after the other",
      async (instances: InstanceSearch) => [
        await instances.count(WITH_INCIDENT),
        await instances.count(WITHOUT_INCIDENT),
      ],
    ],
  ] as const)("of one version in both scopes %s read that version once", async (_, both) => {
    const { camunda, instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      { route: "GET /process-definitions/100", answer: definition("100", "order", 1) },
      BY_VERSION,
    ])

    expect(await both(instances)).toEqual([{ count: 5 }, { count: 20000 }])
    expect(READS_OF_100(camunda)).toHaveLength(1)
  })

  test("of one version fail where that version's read fails, and read it again next time", async () => {
    const { camunda, instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      { route: "GET /process-definitions/100", answer: problem(500, "INTERNAL", "down") },
    ])

    await expect(instances.count(RUNNING_OF_100)).rejects.toMatchObject({
      failure: { status: 500 },
    })
    await expect(instances.count(RUNNING_OF_100)).rejects.toMatchObject({
      failure: { status: 500 },
    })
    expect(READS_OF_100(camunda)).toHaveLength(2)
  })

  test("of one version of a named process read that version's row without reading the version", async () => {
    const { camunda, instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      BY_VERSION,
    ])

    expect(
      await instances.count({
        definitionId: DefinitionId("100"),
        bpmnProcessId: BpmnProcessId("order"),
        lifecycle: "running",
      }),
    ).toEqual({ count: 20005 })
    expect(camunda.requests.map((request) => request.route)).not.toContain(
      "GET /process-definitions/100",
    )
  })

  test.each([
    [{ lifecycle: "running" }, 20016],
    [{ lifecycle: "running", withIncident: true }, 6],
    [{ lifecycle: "running", withIncident: false }, 20010],
  ] as const)(
    "of the whole engine read %o exactly from the statistics of every process",
    async (filter, count) => {
      const { camunda, instances } = readerWith([
        { route: "POST /process-instances/search", answer: CAPPED },
        {
          route: "POST /process-definitions/statistics/process-instances",
          answer: page([
            {
              processDefinitionId: "order",
              activeInstancesWithoutIncidentCount: 20000,
              activeInstancesWithIncidentCount: 5,
            },
            {
              processDefinitionId: "order",
              activeInstancesWithoutIncidentCount: 3,
              activeInstancesWithIncidentCount: 0,
            },
            {
              processDefinitionId: "label",
              activeInstancesWithoutIncidentCount: 7,
              activeInstancesWithIncidentCount: 1,
            },
          ]),
        },
      ])

      expect(await instances.count(filter)).toEqual({ count })
      expect(camunda.requests.map((request) => request.route)).toEqual([
        "POST /process-instances/search",
        "POST /process-definitions/statistics/process-instances",
      ])
    },
  )

  test.each([
    [{}],
    [{ lifecycle: "ended" }],
    [{ lifecycle: "ended", bpmnProcessId: BpmnProcessId("order") }],
    [{ lifecycle: "running", businessKey: "x" }],
    [{ lifecycle: "running", bpmnProcessId: BpmnProcessId("o"), businessKey: "x" }],
    [{ lifecycle: "running", bpmnProcessId: BpmnProcessId("o"), activeElementId: ElementId("x") }],
    [{ lifecycle: "running", bpmnProcessId: BpmnProcessId("o"), instanceIds: [InstanceId("1")] }],
    [
      {
        lifecycle: "running",
        bpmnProcessId: BpmnProcessId("o"),
        variables: [{ name: "a", operator: "equals", valueJson: "1" }],
      },
    ],
  ] as const)("of %o say they are only a lower bound", async (filter) => {
    const { instances } = readerWith([{ route: "POST /process-instances/search", answer: CAPPED }])

    expect(await instances.count(filter as never)).toEqual({ count: 10000, atLeast: true })
  })

  test("say so too when the definition is unknown", async () => {
    const { instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      { route: "GET /process-definitions/100", answer: problem(404, "NOT_FOUND", "missing") },
    ])

    expect(
      await instances.count({ definitionId: DefinitionId("100"), lifecycle: "running" }),
    ).toEqual({ count: 10000, atLeast: true })
  })

  test.each([
    ["every process", { lifecycle: "running" }, STATISTICS],
    ["a process", { bpmnProcessId: BpmnProcessId("order"), lifecycle: "running" }, BY_VERSIONS],
  ] as const)(
    "of %s say so too where the statistics hold more than 10,000 rows",
    async (_, filter, route) => {
      const { instances } = readerWith([
        { route: "POST /process-instances/search", answer: CAPPED },
        { route, answer: page(FULL_PAGE, { totalItems: 10_001 }) },
      ])

      expect(await instances.count(filter)).toEqual({ count: 10000, atLeast: true })
    },
  )

  test("fail where the statistics fail", async () => {
    const { instances } = readerWith([
      { route: "POST /process-instances/search", answer: CAPPED },
      { route: STATISTICS, answer: problem(500, "INTERNAL", "down") },
    ])

    await expect(instances.count({ lifecycle: "running" })).rejects.toMatchObject({
      failure: { status: 500 },
    })
  })
})
