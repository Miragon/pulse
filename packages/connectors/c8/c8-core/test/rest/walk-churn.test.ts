import { describe, expect, test } from "vitest"
import { clientWith, page, type SearchBody, searchOf } from "../support/fake-transport.js"
import { element } from "../support/rows.js"

type Element = ReturnType<typeof element>

const ACTIVE = "POST /element-instances/search"

const elements = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    element(String(index + 1), `Task${String(index + 1)}`, "SERVICE_TASK"),
  )

function leavingAfterFirstPage(rows: readonly Element[], leaving: number) {
  let asked = 0
  return (body: string) => {
    asked += 1
    const { limit, after } = searchOf(body).page
    const present = asked === 1 ? rows : rows.slice(leaving)
    const items = present
      .filter((row) => after === undefined || Number(row.elementInstanceKey) > Number(after))
      .slice(0, limit)
    return page(items, {
      totalItems: present.length,
      endCursor: items.at(-1)?.elementInstanceKey ?? null,
    })
  }
}

const pagesOf = (bodies: readonly unknown[]) => (bodies as SearchBody[]).map((body) => body.page)

describe("a walk by the cursor", () => {
  test("reads on to a short page where rows it read left the set, so no row that stayed is missed", async () => {
    const rows = elements(1_050)
    const { camunda, client } = clientWith([
      { route: ACTIVE, answer: leavingAfterFirstPage(rows, 50) },
    ])

    const active = await client.activeElements("7")

    expect(active.cut).toBe(false)
    expect(active.items.map((row) => row.key)).toEqual(rows.map((row) => row.elementInstanceKey))
    expect(pagesOf(camunda.bodiesOf(ACTIVE))).toEqual([
      { limit: 500 },
      { limit: 500, after: "500" },
      { limit: 500, after: "1000" },
    ])
  })
})
