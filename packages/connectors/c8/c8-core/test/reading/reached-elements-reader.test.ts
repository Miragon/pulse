import { ElementId, InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import type { C8WordsOf } from "../../src/c8-failures.js"
import { C8Runtime } from "../../src/c8-runtime.js"
import { ReachedElementsReader } from "../../src/reading/reached-elements-reader.js"
import {
  clientWith,
  FakeCamundaRest,
  page,
  searchOf,
  type SearchBody,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { instance } from "../support/rows.js"

const SEARCH = "POST /process-instances/search"
const PACK = ElementId("Pack")
const SHIP = ElementId("Ship")
const ROOT = InstanceId("1")

interface Member {
  readonly key: string
  readonly parent: string
  readonly definition?: string
}

const inFilter = (body: SearchBody, field: string) =>
  (body.filter[field] as { readonly $in: readonly string[] } | undefined)?.$in

function treeOf(members: readonly Member[], reachedIn: Readonly<Record<string, string>> = {}) {
  return (raw: string) => {
    const body = searchOf(raw)
    const parents = inFilter(body, "parentProcessInstanceKey")
    if (parents !== undefined) {
      const called = members.filter(({ parent }) => parents.includes(parent))
      const rows = called.map(({ key, parent, definition = "100" }) =>
        instance(key, { parentProcessInstanceKey: parent, processDefinitionKey: definition }),
      )
      return page(rows.slice(0, body.page.limit), { totalItems: rows.length })
    }
    const key = reachedIn[String(body.filter.elementId)]
    const among = key !== undefined && inFilter(body, "processInstanceKey")?.includes(key) === true
    return page(among ? [instance(key)] : [])
  }
}

describe("ReachedElementsReader", () => {
  it("finds the elements the instance and those it called entered, in any state", async () => {
    const tree = [
      { key: "2", parent: "1", definition: "200" },
      { key: "3", parent: "2", definition: "300" },
      { key: "4", parent: "1", definition: "200" },
    ]
    const { camunda, client } = clientWith([{ route: SEARCH, answer: treeOf(tree, { Ship: "3" }) }])
    const reached = await new ReachedElementsReader(client).read(ROOT, [PACK, SHIP])
    expect(reached).toMatchObject({ elementIds: ["Ship"], truncated: false })
    expect(reached.called.map(({ id }) => id)).toStrictEqual(["200", "300"])
    expect(
      (camunda.bodiesOf(SEARCH) as SearchBody[]).map(({ filter, page: { limit } }) => [
        filter,
        limit,
      ]),
    ).toStrictEqual([
      [{ parentProcessInstanceKey: { $in: ["1"] } }, 1_000],
      [{ parentProcessInstanceKey: { $in: ["2", "4"] } }, 998],
      [{ parentProcessInstanceKey: { $in: ["3"] } }, 997],
      [{ processInstanceKey: { $in: ["1", "2", "4", "3"] }, elementId: "Pack" }, 1],
      [{ processInstanceKey: { $in: ["1", "2", "4", "3"] }, elementId: "Ship" }, 1],
    ])
  })

  it.each([
    [999, false],
    [1_000, true],
  ])("looks into 1,000 instances at most: %i called, cut %s", async (count, truncated) => {
    const called = Array.from({ length: count }, (_, n) => ({ key: String(n + 2), parent: "1" }))
    const { camunda, client } = clientWith([{ route: SEARCH, answer: treeOf(called) }])
    const reached = await new ReachedElementsReader(client).read(ROOT, [PACK])
    expect(reached).toMatchObject({ elementIds: [], truncated })
    const last = camunda.bodiesOf(SEARCH).at(-1) as SearchBody
    expect(inFilter(last, "processInstanceKey")).toHaveLength(1_000)
  })

  it("finds nothing for an id no cluster gives, and sends nothing", async () => {
    const { camunda, client } = clientWith([])
    expect(await new ReachedElementsReader(client).read(InstanceId("a-b"), [PACK])).toStrictEqual({
      elementIds: [],
      called: [],
      truncated: false,
    })
    expect(camunda.requests).toStrictEqual([])
  })

  it("is read behind the version floor, a failure in the surface's words", async () => {
    const wordsOf: C8WordsOf = (_error, kind) => ({ message: kind })
    const camunda = new FakeCamundaRest([
      TOPOLOGY,
      { route: SEARCH, answer: treeOf([], { Pack: "1" }) },
    ])
    const runtime = C8Runtime.over(camunda, { wordsOf })
    expect(await runtime.getReachedElements(ROOT, [PACK])).toStrictEqual({
      elementIds: ["Pack"],
      called: [],
      truncated: false,
    })
    expect(camunda.requests[0]?.route).toBe(TOPOLOGY.route)
  })
})
