import { describe, expect, test } from "vitest"
import { clientWith, pagedByCursor, problem, type SearchBody } from "../support/fake-transport.js"
import { element } from "../support/rows.js"

const PAGE = 500
const MOST_ROWS = 10_000
const FIRST_KEY = 1_000

const keyAt = (row: number) => String(FIRST_KEY + 2 * row)

function walkOf(count: number) {
  const rows = Array.from({ length: count }, (_, row) =>
    element(keyAt(row), `Step${String(row)}`, "SERVICE_TASK", { state: "COMPLETED" }),
  )
  const { camunda, client } = clientWith([
    { route: "POST /element-instances/search", answer: pagedByCursor(rows) },
  ])
  const bodies = () => camunda.bodiesOf("POST /element-instances/search") as SearchBody[]
  return { client, bodies }
}

describe("the walk over an instance's element instances in key order", () => {
  test("asks for the instance's element instances in key order, 500 a page", async () => {
    const { client, bodies } = walkOf(3)

    const rows = await client.elementsUpTo("7", keyAt(2))

    expect(rows.items.map((row) => [row.key, row.elementId])).toEqual([
      [keyAt(0), "Step0"],
      [keyAt(1), "Step1"],
      [keyAt(2), "Step2"],
    ])
    expect(rows.cut).toBe(false)
    expect(bodies()).toEqual([
      {
        filter: { processInstanceKey: "7" },
        sort: [{ field: "elementInstanceKey", order: "ASC" }],
        page: { limit: PAGE },
      },
    ])
  })

  test.each([
    ["the first row of the first page", 0, 1],
    ["the last row of the first page", PAGE - 1, 1],
    ["the first row of the second page", PAGE, 2],
    ["the last row of the second page", 2 * PAGE - 1, 2],
    ["the first row of the third page", 2 * PAGE, 3],
  ])("stops after the page that holds the key at %s", async (_, row, pages) => {
    const { client, bodies } = walkOf(3 * PAGE + 1)

    const rows = await client.elementsUpTo("7", keyAt(row))

    expect(bodies()).toHaveLength(pages)
    expect(rows).toMatchObject({ cut: false })
    expect(rows.items).toHaveLength(pages * PAGE)
    expect(bodies().map((body) => body.page.after)).toEqual(
      Array.from({ length: pages }, (__, page) => (page === 0 ? undefined : String(page * PAGE))),
    )
  })

  test("stops after the page that passes a key it does not hold", async () => {
    const { client, bodies } = walkOf(3 * PAGE)

    const rows = await client.elementsUpTo("7", String(Number(keyAt(PAGE - 1)) + 1))

    expect(bodies()).toHaveLength(2)
    expect(rows.items.at(-1)?.key).toBe(keyAt(2 * PAGE - 1))
  })

  test("reads to the end of a list that holds no key that far", async () => {
    const { client, bodies } = walkOf(PAGE + 3)

    const rows = await client.elementsUpTo("7", "9000000")

    expect(bodies()).toHaveLength(2)
    expect(rows).toMatchObject({ cut: false })
    expect(rows.items).toHaveLength(PAGE + 3)
  })

  test("stops at 10,000 rows and says it was cut there", async () => {
    const { client, bodies } = walkOf(MOST_ROWS + 1)

    const rows = await client.elementsUpTo("7", keyAt(MOST_ROWS))

    expect(rows.cut).toBe(true)
    expect(rows.items).toHaveLength(MOST_ROWS)
    expect(rows.items.at(-1)?.key).toBe(keyAt(MOST_ROWS - 1))
    expect(bodies()).toHaveLength(MOST_ROWS / PAGE)
    expect(bodies().at(-1)?.page).toEqual({ limit: PAGE + 1, after: String(MOST_ROWS - PAGE) })
  })

  test("reads the 10,000th row whole when it is the last", async () => {
    const { client } = walkOf(MOST_ROWS)

    const rows = await client.elementsUpTo("7", keyAt(MOST_ROWS - 1))

    expect(rows).toMatchObject({ cut: false })
    expect(rows.items).toHaveLength(MOST_ROWS)
  })

  test("fails when the cluster fails a page", async () => {
    const { client } = clientWith([
      {
        route: "POST /element-instances/search",
        answer: problem(500, "INTERNAL_SERVER_ERROR", "The search failed."),
      },
    ])

    await expect(client.elementsUpTo("7", "9")).rejects.toMatchObject({
      failure: { status: 500, detail: "The search failed." },
    })
  })
})
