import { BpmnProcessId, DefinitionId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionReader } from "../../src/reading/definition-reader.js"
import {
  clientWith,
  page,
  pagedByCursor,
  type RestRoute,
  type SearchBody,
  searchOf,
} from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const LATEST = "POST /process-definitions/search"
const INCIDENTS = "POST /incidents/search"
const STATISTICS = "POST /process-definitions/statistics/process-instances"
const BY_VERSION = "POST /process-definitions/statistics/process-instances-by-version"

function readerWith(routes: readonly RestRoute[]) {
  const { camunda, client } = clientWith(routes)
  return { camunda, definitions: new DefinitionReader(client) }
}

function counts(bpmnProcessId: string, withoutIncident: number, extra: object = {}) {
  return {
    processDefinitionId: bpmnProcessId,
    activeInstancesWithoutIncidentCount: withoutIncident,
    activeInstancesWithIncidentCount: 0,
    ...extra,
  }
}

function statisticsPastTheCap(first: readonly unknown[]) {
  const rows = [
    ...first,
    ...Array.from({ length: 10_001 - first.length }, (_, n) => counts(`filler-${String(n)}`, 1)),
  ]
  return (body: string) => {
    const { from = 0, limit } = searchOf(body).page
    return page(rows.slice(from, from + limit), { totalItems: rows.length })
  }
}

const filtered = (field: string, value: unknown) => (body: string) =>
  JSON.stringify((searchOf(body).filter as SearchBody["filter"] | undefined)?.[field]) ===
  JSON.stringify(value)

const summary = (key: string, id: string, version: number, running: number) => ({
  latest: {
    id: DefinitionId(key),
    bpmnProcessId: BpmnProcessId(id),
    tenantId: null,
    version,
    name: `${id} name`,
  },
  running,
  withIncident: 0,
  incidents: 0,
})

describe("the processes a cluster's status reads", () => {
  test("of the whole cluster, those whose statistics it read past the cap, never a failure", async () => {
    const { camunda, definitions } = readerWith([
      {
        route: LATEST,
        answer: page([definition("100", "order", 2), definition("200", "unread", 1)]),
      },
      { route: STATISTICS, answer: statisticsPastTheCap([counts("order", 3)]) },
      { route: INCIDENTS, answer: page([], { totalItems: 7 }) },
    ])

    expect(await definitions.read()).toEqual({
      definitions: [summary("100", "order", 2, 3)],
      cut: true,
      listed: true,
      openIncidents: { count: 7 },
    })
    expect(camunda.requests.filter(({ route }) => route === STATISTICS)).toHaveLength(20)
    expect(camunda.bodiesOf(INCIDENTS)).toEqual([
      expect.objectContaining({ filter: { state: "ACTIVE" }, page: { limit: 0 } }),
    ])
    await expect(definitions.list()).rejects.toThrow(
      "The cluster holds more than 10,000 processes with running instances, more than Pulse reads at once.",
    )
  })

  test("of the whole cluster, the first 10,000 processes where it holds more", async () => {
    const latest = Array.from({ length: 10_001 }, (_, n) =>
      definition(String(1000 + n), `p-${String(n)}`, 1),
    )
    const { definitions } = readerWith([
      { route: LATEST, answer: pagedByCursor(latest) },
      { route: STATISTICS, answer: { items: [counts("p-0", 2)] } },
      {
        route: INCIDENTS,
        answer: page([], { totalItems: 10_000, hasMoreTotalItems: true }),
      },
    ])

    const read = await definitions.read()

    expect(read).toMatchObject({
      cut: true,
      listed: true,
      openIncidents: { count: 10_000, atLeast: true },
    })
    expect(read.definitions).toHaveLength(10_000)
    expect(read.definitions[0]).toEqual(summary("1000", "p-0", 1, 2))
  })

  test("of the whole cluster, every process with nothing cut where it holds fewer", async () => {
    const { camunda, definitions } = readerWith([
      { route: LATEST, answer: page([definition("100", "order", 2)]) },
      { route: STATISTICS, answer: { items: [] } },
    ])

    expect(await definitions.read()).toEqual({
      definitions: [summary("100", "order", 2, 0)],
      cut: false,
      listed: true,
    })
    expect(camunda.bodiesOf(INCIDENTS)).toEqual([])
  })

  test("of the whole cluster, none listed where it lists none", async () => {
    const { definitions } = readerWith([
      { route: LATEST, answer: page([]) },
      { route: STATISTICS, answer: { items: [] } },
    ])

    expect(await definitions.read()).toEqual({ definitions: [], cut: false, listed: false })
  })

  test("of named processes, their versions and statistics alone, in each tenant", async () => {
    const { camunda, definitions } = readerWith([
      {
        route: LATEST,
        when: filtered("processDefinitionId", "order"),
        answer: page([
          definition("102", "order", 2, { tenantId: "north" }),
          definition("101", "order", 2, { state: "DELETED" }),
          definition("100", "order", 1),
        ]),
      },
      { route: LATEST, when: filtered("processDefinitionId", "nowhere"), answer: page([]) },
      {
        route: BY_VERSION,
        when: filtered("processDefinitionId", "order"),
        answer: {
          items: [
            { processDefinitionKey: "100", ...counts("order", 1) },
            { processDefinitionKey: "102", ...counts("order", 2), tenantId: "north" },
            { processDefinitionKey: "103", ...counts("order", 4), tenantId: "north" },
          ],
        },
      },
      {
        route: BY_VERSION,
        when: filtered("processDefinitionId", "nowhere"),
        answer: { items: [] },
      },
    ])

    const read = await definitions.readNamed(["order", "nowhere"])

    expect(read).toEqual({
      definitions: [
        {
          ...summary("102", "order", 2, 6),
          latest: { ...summary("102", "order", 2, 6).latest, tenantId: TenantId("north") },
        },
        summary("100", "order", 1, 1),
      ],
      cut: false,
      listed: true,
    })
    expect(camunda.requests.map(({ route }) => route).sort()).toEqual([
      LATEST,
      LATEST,
      BY_VERSION,
      BY_VERSION,
    ])
  })

  test("of named processes, counts each one's incidents in its tenant where it runs in several", async () => {
    const { camunda, definitions } = readerWith([
      {
        route: LATEST,
        answer: page([
          definition("102", "order", 1, { tenantId: "north" }),
          definition("100", "order", 1),
        ]),
      },
      {
        route: BY_VERSION,
        answer: {
          items: [
            {
              processDefinitionKey: "102",
              ...counts("order", 0, { activeInstancesWithIncidentCount: 1 }),
            },
          ],
        },
      },
      { route: "POST /incidents/search", answer: page([], { totalItems: 1 }) },
    ])

    const read = await definitions.readNamed(["order"])

    expect(read.definitions.map(({ incidents }) => incidents)).toEqual([1, 0])
    expect(camunda.bodiesOf("POST /incidents/search")).toEqual([
      expect.objectContaining({
        filter: { processDefinitionId: "order", tenantId: "north", state: "ACTIVE" },
        page: { limit: 0 },
      }),
    ])
  })

  test("of named processes, counts the incidents of one that runs in one tenant in every tenant", async () => {
    const { camunda, definitions } = readerWith([
      { route: LATEST, answer: page([definition("100", "order", 1)]) },
      {
        route: BY_VERSION,
        answer: {
          items: [
            {
              processDefinitionKey: "100",
              ...counts("order", 0, { activeInstancesWithIncidentCount: 1 }),
            },
          ],
        },
      },
      { route: INCIDENTS, answer: page([], { totalItems: 1 }) },
    ])

    const read = await definitions.readNamed(["order"])

    expect(read.definitions.map(({ incidents }) => incidents)).toEqual([1])
    expect(camunda.bodiesOf(INCIDENTS)).toEqual([
      expect.objectContaining({ filter: { processDefinitionId: "order", state: "ACTIVE" } }),
    ])
  })

  test("of named processes the cluster lacks, whether it lists any process to the client", async () => {
    const asked = (any: unknown) =>
      readerWith([
        { route: LATEST, when: filtered("processDefinitionId", "nowhere"), answer: page([]) },
        { route: LATEST, when: (body) => !("filter" in searchOf(body)), answer: any },
        { route: BY_VERSION, answer: { items: [] } },
      ])
    const lacking = asked(page([definition("100", "order", 1, { state: "DRAINING" })]))
    const empty = asked(page([]))

    expect(await lacking.definitions.readNamed(["nowhere"])).toEqual({
      definitions: [],
      cut: false,
      listed: true,
    })
    expect(await empty.definitions.readNamed(["nowhere"])).toEqual({
      definitions: [],
      cut: false,
      listed: false,
    })
    expect(lacking.camunda.bodiesOf(LATEST).at(-1)).toEqual({ page: { limit: 500 } })
  })

  test("of named processes the cluster lacks, listed only at a version not deleted, read up to the first", async () => {
    const deleted = (n: number) =>
      definition(String(1000 + n), `gone-${String(n)}`, 1, { state: "DELETED" })
    const asked = (rows: readonly unknown[]) =>
      readerWith([
        { route: LATEST, when: filtered("processDefinitionId", "nowhere"), answer: page([]) },
        {
          route: LATEST,
          when: (body) => !("filter" in searchOf(body)),
          answer: pagedByCursor(rows),
        },
        { route: BY_VERSION, answer: { items: [] } },
      ])
    const listedOf = async (rows: readonly unknown[]) => {
      const { camunda, definitions } = asked(rows)
      const { listed } = await definitions.readNamed(["nowhere"])
      return [listed, camunda.bodiesOf(LATEST).length - 1]
    }
    const gone = Array.from({ length: 501 }, (_, n) => deleted(n))

    expect(await listedOf(gone)).toEqual([false, 2])
    expect(await listedOf([...gone.slice(0, 500), definition("1", "order", 1), ...gone])).toEqual([
      true,
      2,
    ])
    const pastTheCap = Array.from({ length: 10_001 }, (_, n) => deleted(n))
    expect(await listedOf(pastTheCap)).toEqual([true, 20])
  })
})
