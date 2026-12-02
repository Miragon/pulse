import { describe, expect, test } from "vitest"
import { ElementScopes } from "../../src/reading/element-scopes.js"
import type { CamundaClient, ElementInstanceView } from "../../src/rest/index.js"
import { clientWith, pagedByCursor, problem, type RestRoute } from "../support/fake-transport.js"
import { element } from "../support/rows.js"

const MOST_REMEMBERED = 10_000
const MOST_WALKED = 10_000
const MOST_PAGES = 20
const WALK = "POST /element-instances/search"
const OLDEST_READ = "100000"

const step = (key: string) => element(key, `Step${key}`, "SERVICE_TASK", { state: "COMPLETED" })
const deep = (count: number) => Array.from({ length: count }, (_, index) => String(10 + index))
const stepsOf = (keys: readonly string[]) => keys.map((key) => `Step${key}`)
const lookup = (key: string): RestRoute => ({
  route: `GET /element-instances/${key}`,
  answer: step(key),
})
const lookupsOf = (keys: readonly string[]) => keys.map((key) => `GET /element-instances/${key}`)
const down = problem(500, "INTERNAL_SERVER_ERROR", "down")

function scopesWith(walked: readonly string[], routes: readonly RestRoute[] = []) {
  const answer = pagedByCursor(walked.map(step))
  const { camunda, client } = clientWith([
    ...(walked.length === 0 ? [] : [{ route: WALK, answer }]),
    ...routes,
  ])
  const sent = () => camunda.requests.map((request) => request.route)
  return { scopes: new ElementScopes(client), sent }
}

const idsOf = (found: readonly ElementInstanceView[]) => found.map((scope) => scope.elementId)

function counted() {
  const asked: string[] = []
  const client = {
    elementInstance: (key: string): Promise<ElementInstanceView> => {
      asked.push(key)
      return Promise.resolve({
        key,
        elementId: "Poll",
        type: "SERVICE_TASK",
        state: "COMPLETED",
        startedAt: "2026-11-05T10:00:00.000Z",
      })
    },
  } as unknown as CamundaClient
  return { asked, scopes: new ElementScopes(client) }
}

describe("the element scopes", () => {
  test.each([[OLDEST_READ], [undefined]])(
    "read nothing for no key, the oldest step %j",
    async (oldest) => {
      const { scopes, sent } = scopesWith([])

      expect(await scopes.of("1", [], oldest)).toEqual([])
      expect(sent()).toEqual([])
    },
  )

  test.each([
    ["one key", 1],
    ["20 keys", MOST_PAGES],
  ])(
    "look up by its key each of %s below the oldest step read, no more than the walk's pages",
    async (_, count) => {
      const keys = deep(count)
      const { scopes, sent } = scopesWith([], keys.map(lookup))

      expect(idsOf(await scopes.of("1", keys, OLDEST_READ)).toSorted()).toEqual(stepsOf(keys))
      expect(sent().toSorted()).toEqual(lookupsOf(keys))
    },
  )

  test("walk to the keys below the oldest step read past the walk's pages, and remember them", async () => {
    const keys = deep(MOST_PAGES + 1)
    const { scopes, sent } = scopesWith(["3", ...keys, "50"])

    expect(idsOf(await scopes.of("1", keys, OLDEST_READ))).toEqual(stepsOf(keys))
    expect(idsOf(await scopes.of("1", keys, OLDEST_READ))).toEqual(stepsOf(keys))
    expect(sent()).toEqual([WALK])
  })

  test.each([
    ["look up by its key", MOST_PAGES, deep(MOST_PAGES).map(lookup), lookupsOf(deep(MOST_PAGES))],
    ["walk for", MOST_PAGES + 1, [], [WALK]],
  ])(
    "%s each of %j keys once where one of them is named twice",
    async (_, count, routes, routesSent) => {
      const keys = deep(count)
      const { scopes, sent } = scopesWith(routes.length === 0 ? keys : [], routes)

      expect(idsOf(await scopes.of("1", [...keys, "10"], OLDEST_READ)).toSorted()).toEqual(
        stepsOf(keys),
      )
      expect(sent().toSorted()).toEqual(routesSent)
    },
  )

  test("leave a key the walk passed without finding it unknown, and look it up nowhere else", async () => {
    const keys = deep(MOST_PAGES + 2)
    const { scopes, sent } = scopesWith(keys.filter((key) => key !== "15"))

    expect(idsOf(await scopes.of("1", keys, OLDEST_READ))).toEqual(
      stepsOf(keys.filter((key) => key !== "15")),
    )
    expect(sent()).toEqual([WALK])
  })

  test("look a key at or above the oldest step read up by its key, beside the walk", async () => {
    const keys = deep(MOST_PAGES + 1)
    const newer = [OLDEST_READ, "100001"]
    const { scopes, sent } = scopesWith(keys, newer.map(lookup))

    const found = await scopes.of("1", ["100001", ...keys, OLDEST_READ], OLDEST_READ)

    expect(idsOf(found).toSorted()).toEqual(stepsOf([...newer, ...keys]).toSorted())
    expect(sent().toSorted()).toEqual([...lookupsOf(newer), WALK])
  })

  test("look every key up by its key where the read holds every step", async () => {
    const keys = deep(MOST_PAGES + 1)
    const { scopes, sent } = scopesWith([], keys.map(lookup))

    expect(idsOf(await scopes.of("1", keys, undefined)).toSorted()).toEqual(stepsOf(keys))
    expect(sent().toSorted()).toEqual(lookupsOf(keys))
  })

  test("look up by its key each key past the 10,000 steps the walk reads, none below", async () => {
    const walked = Array.from({ length: MOST_WALKED + 1 }, (_, index) => String(10 + 2 * index))
    const [last, past] = [walked[MOST_WALKED - 1] ?? "", walked[MOST_WALKED] ?? ""]
    const early = walked.slice(0, MOST_PAGES)
    const { scopes, sent } = scopesWith(walked, [
      { route: `GET /element-instances/${past}`, answer: step(past) },
      { route: "GET /element-instances/90000", answer: problem(404, "NOT_FOUND", "missing") },
    ])

    const found = await scopes.of("1", ["11", ...early, last, past, "90000"], OLDEST_READ)

    expect(idsOf(found)).toEqual(stepsOf([...early, last, past]))
    expect(sent().filter((route) => route === WALK)).toHaveLength(MOST_WALKED / 500)
    expect(
      sent()
        .filter((route) => route !== WALK)
        .toSorted(),
    ).toEqual([`GET /element-instances/${past}`, "GET /element-instances/90000"])
  })

  test("leave a scope the caller may not read unknown, walked or by its key, as a gone one", async () => {
    const keys = deep(MOST_PAGES)
    const { scopes } = scopesWith(keys, [
      { route: "GET /element-instances/4", answer: problem(404, "NOT_FOUND", "missing") },
      { route: "GET /element-instances/100002", answer: problem(404, "NOT_FOUND", "missing") },
    ])

    expect(idsOf(await scopes.of("1", ["4", ...keys, "100002"], OLDEST_READ))).toEqual(
      stepsOf(keys),
    )
    expect(await scopes.of("1", ["4"], OLDEST_READ)).toEqual([])
  })

  test.each([
    ["the walk", [{ route: WALK, answer: down }], deep(MOST_PAGES + 1)],
    ["a lookup by key", [{ route: "GET /element-instances/100002", answer: down }], ["100002"]],
    [
      "a lookup by key below the oldest step read",
      [{ route: "GET /element-instances/4", answer: down }],
      ["4"],
    ],
  ])("fail when %s fails", async (_, routes, keys) => {
    const { scopes } = scopesWith([], routes)

    await expect(scopes.of("1", keys, OLDEST_READ)).rejects.toMatchObject({
      failure: { status: 500, detail: "down" },
    })
  })

  test("forget what they hold once they hold 10,000 elements", async () => {
    const { asked, scopes } = counted()

    for (let index = 0; index <= MOST_REMEMBERED; index += 1) {
      await scopes.of("1", [String(index)], undefined)
    }
    await scopes.of("1", [String(MOST_REMEMBERED)], undefined)
    await scopes.of("1", ["0"], undefined)

    expect(asked).toHaveLength(MOST_REMEMBERED + 2)
    expect(asked.at(-1)).toBe("0")
  })
})
