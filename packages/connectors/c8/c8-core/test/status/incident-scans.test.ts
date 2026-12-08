import { BpmnProcessId, PageCursor } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import { type IncidentScanOptions, IncidentScans } from "../../src/status/incident-scans.js"
import {
  FakeCamundaRest,
  pagedByCursor,
  problem,
  searchOf as bodyOf,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { definition, incident as incidentRow } from "../support/rows.js"
import { goneIncident, incident, searchOf, worldRuntime } from "../support/status-rows.js"

function scanOver(search: ReturnType<typeof searchOf>) {
  return IncidentScans.walk(worldRuntime({ searchIncidents: (_, page) => search(page) }), {})
}

const idsOf = (count: number, from = 0) =>
  Array.from({ length: count }, (_, n) => incident(from + n).id)

describe("the scan of a cluster's newest open incidents", () => {
  test("reads every open incident newest first, a page of 100 after the cursor of the one before", async () => {
    const search = searchOf(700)

    const scan = await scanOver(search)

    expect(scan).toEqual({
      items: Array.from({ length: 700 }, (_, n) => incident(n)),
      truncated: false,
    })
    expect(search.mock.calls.map(([page]) => page)).toStrictEqual([
      { limit: 100 },
      ...[100, 200, 300, 400, 500, 600].map((after) => ({ limit: 100, after: String(after) })),
    ])
  })

  test("stops at 1,000 incidents and says it stopped, so what it counts is a lower bound", async () => {
    const search = searchOf(2500)

    const scan = await scanOver(search)

    expect(scan.items.map(({ id }) => id)).toEqual(idsOf(IncidentScans.LIMIT))
    expect(scan.truncated).toBe(true)
    expect(search).toHaveBeenCalledTimes(10)
  })

  test("says nothing was cut where the cluster's last incident ends the scan at 1,000", async () => {
    const scan = await scanOver(searchOf(1000))

    expect(scan.items).toHaveLength(1000)
    expect(scan.truncated).toBe(false)
  })

  test("asks no more than the scan still holds where the cluster answers shorter pages", async () => {
    const search = searchOf(2000, 60)

    const scan = await scanOver(search)

    expect(scan.items.map(({ id }) => id)).toEqual(idsOf(1000))
    expect(scan.truncated).toBe(true)
    const pages = search.mock.calls.map(([page]) => page)
    expect(pages).toHaveLength(17)
    expect(pages.at(-1)).toEqual({ limit: 40, after: "960" })
  })

  test("says it stopped where the cluster answered a part of a page", async () => {
    const search = searchOf(30)

    const scan = await IncidentScans.walk(
      worldRuntime({
        searchIncidents: async (_, page) => ({ ...(await search(page)), part: true }),
      }),
      {},
    )

    expect(scan).toEqual({
      items: Array.from({ length: 30 }, (_, n) => incident(n)),
      truncated: true,
    })
  })

  test("reads by the filter it is given, the same on every page", async () => {
    const filters: unknown[] = []
    const search = searchOf(150)
    const filter = { bpmnProcessId: BpmnProcessId("pulse-label") }

    await IncidentScans.walk(
      worldRuntime({
        searchIncidents: (asked, page) => {
          filters.push(asked)
          return search(page)
        },
      }),
      filter,
    )

    expect(filters).toEqual([filter, filter])
  })

  test("keeps the incidents of versions a cluster no longer answers apart, of the newest 1,000, a page of 100", async () => {
    const rows = Array.from({ length: 1800 }, (_, n) =>
      incidentRow(String(10_000 + n), { processDefinitionKey: n % 3 === 2 ? "404" : "100" }),
    )
    const camunda = new FakeCamundaRest([
      TOPOLOGY,
      { route: "POST /incidents/search", answer: pagedByCursor(rows) },
      { route: "GET /process-definitions/100", answer: definition("100", "order", 4) },
      { route: "GET /process-definitions/404", answer: problem(404, "NOT_FOUND", "gone") },
    ])
    const runtime = C8Runtime.over(camunda, { wordsOf: () => ({ message: "failed" }) })

    const scan = await IncidentScans.walk(runtime, {})

    expect(scan.items).toHaveLength(667)
    expect(scan.gone).toHaveLength(333)
    expect(scan.truncated).toBe(true)
    expect(scan.items.every(({ definition: version }) => version.id === "100")).toBe(true)
    expect(scan.gone?.[0]).toEqual({
      id: "10002",
      instanceId: "200",
      definition: { id: "404", bpmnProcessId: "order", tenantId: null },
      elementId: "Charge",
      type: "JOB_NO_RETRIES",
      message: "Card expired",
      createdAt: "2026-11-05T10:00:00.000Z",
    })
    expect(IncidentScans.incidentsOf(scan).map(({ id }) => id)).toEqual([
      ...scan.items.map(({ id }) => id),
      ...(scan.gone ?? []).map(({ id }) => id),
    ])
    const limits = camunda
      .bodiesOf("POST /incidents/search")
      .map((body) => bodyOf(JSON.stringify(body)).page.limit)
    expect(Math.max(...limits)).toBe(IncidentScans.PAGE)
  })
})

describe("a scan to the limit and the page size its caller names", () => {
  const walkOver = (search: ReturnType<typeof searchOf>, options: IncidentScanOptions) =>
    IncidentScans.walk(worldRuntime({ searchIncidents: (_, page) => search(page) }), {}, options)
  const pagesOf = (search: ReturnType<typeof searchOf>) => search.mock.calls.map(([page]) => page)

  test("reads pages of the size it is given and asks the last one for no more than the limit leaves", async () => {
    const search = searchOf(2500)

    const scan = await walkOver(search, { limit: 1200, page: 500 })

    expect(scan.items.map(({ id }) => id)).toEqual(idsOf(1200))
    expect(scan.truncated).toBe(true)
    expect(pagesOf(search)).toStrictEqual([
      { limit: 500 },
      { limit: 500, after: "500" },
      { limit: 200, after: "1000" },
    ])
  })

  test("says nothing was cut where the runtime's last incident ends the scan at its limit", async () => {
    const scan = await walkOver(searchOf(1200), { limit: 1200, page: 500 })

    expect(scan.items).toHaveLength(1200)
    expect(scan.truncated).toBe(false)
  })

  test("keeps 1,000 and pages of 100 where its caller names the other alone", async () => {
    const paged = searchOf(2500)
    const limited = searchOf(2500)

    const byPage = await walkOver(paged, { page: 250 })
    const byLimit = await walkOver(limited, { limit: 150 })

    expect(byPage.items).toHaveLength(1000)
    expect(byPage.truncated).toBe(true)
    expect(pagesOf(paged).map(({ limit }) => limit)).toStrictEqual([250, 250, 250, 250])
    expect(byLimit.items.map(({ id }) => id)).toEqual(idsOf(150))
    expect(pagesOf(limited)).toStrictEqual([{ limit: 100 }, { limit: 50, after: "100" }])
  })

  test("asks one page of the limit where the page is larger", async () => {
    const search = searchOf(500)

    const scan = await walkOver(search, { limit: 30, page: 100 })

    expect(scan.items.map(({ id }) => id)).toEqual(idsOf(30))
    expect(scan.truncated).toBe(true)
    expect(pagesOf(search)).toStrictEqual([{ limit: 30 }])
  })

  test("takes a limit and a page of one, the least it walks by", async () => {
    const paged = searchOf(500)
    const limited = searchOf(500)

    const byPage = await walkOver(paged, { limit: 3, page: 1 })
    await walkOver(limited, { limit: 1 })

    expect(byPage.items.map(({ id }) => id)).toEqual(idsOf(3))
    expect(byPage.truncated).toBe(true)
    expect(pagesOf(paged)).toStrictEqual([
      { limit: 1 },
      { limit: 1, after: "1" },
      { limit: 1, after: "2" },
    ])
    expect(pagesOf(limited)).toStrictEqual([{ limit: 1 }])
  })

  test.each([0, -100, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses a limit or a page of %s before it reads, each no safe whole number of at least 1",
    async (wrong) => {
      const search = searchOf(10)

      await expect(walkOver(search, { limit: wrong })).rejects.toThrow(
        new RangeError(
          `A scan's limit is a safe whole number of at least 1, not ${String(wrong)}.`,
        ),
      )
      await expect(walkOver(search, { page: wrong })).rejects.toThrow(
        new RangeError(`A scan's page is a safe whole number of at least 1, not ${String(wrong)}.`),
      )
      expect(search).not.toHaveBeenCalled()
    },
  )

  test("refuses a whole number past the safe integers as no safe one, before it reads", async () => {
    const search = searchOf(10)

    await expect(walkOver(search, { limit: 2 ** 53 })).rejects.toThrow(
      new RangeError("A scan's limit is a safe whole number of at least 1, not 9007199254740992."),
    )
    await expect(walkOver(search, { page: 2 ** 53 })).rejects.toThrow(
      new RangeError("A scan's page is a safe whole number of at least 1, not 9007199254740992."),
    )
    expect(search).not.toHaveBeenCalled()
  })
})

describe("the scan of c8-core's runtime", () => {
  test("hands its incidents newest first, those of versions gone among them", () => {
    const scan = {
      items: [incident(1), incident(4), incident(5)],
      gone: [goneIncident(2), goneIncident(3), goneIncident(6)],
      truncated: false,
    }

    expect(IncidentScans.incidentsOf(scan).map(({ id }) => id)).toEqual(idsOf(6, 1))
    expect(
      IncidentScans.incidentsOf({ items: [incident(2), incident(1)], truncated: false }),
    ).toEqual([incident(2), incident(1)])
  })

  test("counts the incidents of versions gone toward its 1,000, so its last page asks for the rest", async () => {
    const runtime = C8Runtime.over(new FakeCamundaRest([]), {
      wordsOf: () => ({ message: "failed" }),
    })
    const pages = vi.spyOn(runtime, "scanIncidents").mockImplementation((_, page) => {
      const from = page.after === undefined ? 0 : Number(page.after)
      const rows = Math.min(page.limit, 60)
      return Promise.resolve({
        items: Array.from({ length: rows / 2 }, (__, n) => incident(from + n)),
        gone: Array.from({ length: rows / 2 }, (__, n) => goneIncident(from + rows / 2 + n)),
        next: PageCursor(String(from + rows)),
      })
    })

    const scan = await IncidentScans.walk(runtime, {})

    expect(scan.items.length + (scan.gone?.length ?? 0)).toBe(IncidentScans.LIMIT)
    expect(scan.truncated).toBe(true)
    expect(pages.mock.calls.map(([, page]) => page.limit)).toEqual([
      ...Array.from({ length: 16 }, () => 100),
      40,
    ])
  })
})

describe("the scans of several processes", () => {
  test("hold each scan's incidents in their order, cut where any one was", () => {
    const [first, second, third] = [incident(1), incident(2), incident(3)]

    expect(
      IncidentScans.merged([
        { items: [first], truncated: false },
        { items: [second, third], truncated: true },
      ]),
    ).toEqual({ items: [first, second, third], truncated: true })
    expect(IncidentScans.merged([{ items: [first], truncated: false }])).toEqual({
      items: [first],
      truncated: false,
    })
    expect(IncidentScans.merged([])).toEqual({ items: [], truncated: false })
  })
})
