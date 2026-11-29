import { InstanceId, PageCursor, type InstanceSummary } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { Finder, ScreenJson, type FindModel, type RunningFinds } from "../../src/builder/index.js"
import { Instances } from "./support/instances.js"
import { ScreenWorld } from "./support/world.js"

const hit = (id: string): InstanceSummary =>
  Instances.summary({ id: InstanceId(id), businessKey: "ORD-9" })

const hits = (prefix: string, count: number): InstanceSummary[] =>
  Array.from({ length: count }, (_, index) => hit(`${prefix}-${String(index)}`))

const NEXT = PageCursor("next")

function found(history: readonly InstanceSummary[], running: RunningFinds, more = false) {
  return ScreenJson.find(
    Finder.of({
      engine: "prod-a",
      asOf: ScreenWorld.AS_OF,
      byId: { items: [] },
      byBusinessKey: more ? { items: history, next: NEXT } : { items: history },
      historyGap: { running: 30, counted: 10 },
      running,
    }),
  )
}

const ids = (screen: ReturnType<typeof found>) => screen.hits.map((each) => each.id)

describe("the business key's hits of the history and the runtime", () => {
  test("list the history's first, then the runtime's it lacks, each once, at most Finder.MOST", () => {
    const history = hits("history", 15)
    const runtime = [...history.slice(0, 3), ...hits("runtime", 10)]

    const screen = found(history, { byId: [], byBusinessKey: runtime, cut: false })

    expect(ids(screen)).toEqual([
      ...history.map((each) => each.id),
      ...hits("runtime", 5).map((each) => each.id),
    ])
    expect(screen.hits).toHaveLength(Finder.MOST)
    expect(screen.cut).toBe(true)
    expect(screen.runtimeHits).toBe(true)
  })

  test("are cut where the history holds more, the newest still where the runtime added none", () => {
    const history = hits("history", Finder.MOST)

    const screen = found(
      history,
      { byId: [], byBusinessKey: history.slice(0, 4), cut: false },
      true,
    )

    expect(ids(screen)).toEqual(history.map((each) => each.id))
    expect(screen.cut).toBe(true)
    expect(screen).not.toHaveProperty("runtimeHits")
  })

  test("are cut where the runtime holds more, which may lack from the history too", () => {
    const history = hits("history", 2)

    const screen = found(history, { byId: [], byBusinessKey: history, cut: true })

    expect(ids(screen)).toEqual(history.map((each) => each.id))
    expect(screen.cut).toBe(true)
    expect(screen.runtimeHits).toBe(true)
  })

  test("are whole where neither side holds more and together they fit", () => {
    const screen = found(hits("history", 5), {
      byId: [],
      byBusinessKey: hits("runtime", 2),
      cut: false,
    })

    expect(screen.hits).toHaveLength(7)
    expect(screen.cut).toBe(false)
    expect(screen.runtimeHits).toBe(true)
  })
})

describe("a model built without the members a later release added", () => {
  test("builds its JSON form: no hit marked called, no runtime read", () => {
    const model: FindModel = {
      engine: "prod-a",
      asOf: ScreenWorld.AS_OF,
      hits: [hit("root"), { ...hit("called"), parentInstanceId: InstanceId("root") }],
      cut: false,
    }

    const screen = ScreenJson.find(model)

    expect(screen.hits.map((each) => [each.id, each.called ?? false])).toEqual([
      ["root", false],
      ["called", false],
    ])
    expect(screen).not.toHaveProperty("searchedRuntime")
    expect(screen).not.toHaveProperty("runtimeHits")
    expect(screen.historyGap).toBeNull()
  })
})
