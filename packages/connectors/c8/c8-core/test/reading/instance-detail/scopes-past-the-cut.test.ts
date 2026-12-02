import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { problem } from "../../support/fake-transport.js"
import { searchesOf } from "../../support/instance-tree.js"
import {
  historyOf,
  LONG_HISTORY_LIMIT,
  lookedUp,
  poll,
  pollKey,
  scoped,
  WALK,
  walksOf,
} from "../../support/long-history.js"

const POLL = { kind: "element", elementId: "Poll" }
const OLDEST_OF_10_500 = 499
const MOST_PAGES = 20
const MIDWAY = 9_000

const attempts = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => scoped("attempt", pollKey(from + index)))
const polls = (count: number) => Array.from({ length: count }, () => POLL)

describe(
  "the scopes of an instance's variables past its newest 10,000 runs",
  LONG_HISTORY_LIMIT,
  () => {
    test("are read in the instance's key order up to the last one, not one by one", async () => {
      const { camunda, reader } = historyOf(10_500, {
        variables: [
          scoped("orderId", "1"),
          ...attempts(MOST_PAGES),
          scoped("lastAttempt", pollKey(1)),
          scoped("attempt", pollKey(OLDEST_OF_10_500 - 1)),
          scoped("attempt", pollKey(OLDEST_OF_10_500)),
          scoped("note", "100000"),
        ],
        walk: {},
      })

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.variables.map((each) => [each.name, each.scope])).toEqual([
        ["orderId", { kind: "instance" }],
        ...polls(MOST_PAGES).map((scope) => ["attempt", scope]),
        ["lastAttempt", POLL],
        ["attempt", POLL],
        ["attempt", POLL],
        ["note", { kind: "element", elementId: "Review" }],
      ])
      expect(lookedUp(camunda)).toEqual([])
      const walks = searchesOf(camunda, "POST /element-instances/search").filter((search) =>
        JSON.stringify(search).includes(WALK),
      )
      expect(walks).toEqual([
        {
          filter: { processInstanceKey: "1" },
          sort: [{ field: "elementInstanceKey", order: "ASC" }],
          page: { limit: 500 },
        },
      ])
      expect(detail?.truncated).toEqual({
        path: true,
        incidents: false,
        waitStates: false,
        variables: false,
      })
    })

    test("are read once, not again on the next read", async () => {
      const { camunda, reader } = historyOf(10_500, {
        variables: attempts(MOST_PAGES + 1),
        walk: {},
      })

      await reader.read(InstanceId("1"))
      const again = await reader.read(InstanceId("1"))

      expect(again?.variables.map((each) => each.scope)).toEqual(polls(MOST_PAGES + 1))
      expect(walksOf(camunda)).toBe(1)
    })

    test("keep the element of every local variable of the oldest runs, read in one page", async () => {
      const { camunda, reader } = historyOf(10_500, {
        variables: Array.from({ length: 1000 }, (_, index) => scoped("attempt", pollKey(index))),
        walk: {},
      })

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.variables.map((each) => each.scope)).toEqual(
        Array.from({ length: 1000 }, () => POLL),
      )
      expect(walksOf(camunda)).toBe(1)
      expect(lookedUp(camunda)).toEqual([])
      expect(detail?.truncated.variables).toBe(true)
    })

    test("span the pages of the walk where the runs past the cut fill more than one", async () => {
      const { camunda, reader } = historyOf(11_200, {
        variables: Array.from({ length: 1000 }, (_, index) => scoped("attempt", pollKey(index))),
        walk: {},
      })

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.variables.map((each) => each.scope)).toEqual(
        Array.from({ length: 1000 }, () => POLL),
      )
      expect(walksOf(camunda)).toBe(3)
      expect(lookedUp(camunda)).toEqual([])
    })

    test("leave a scope gone since unknown, past the cut in the walk or newer by its key", async () => {
      const newer = "200000"
      const { camunda, reader } = historyOf(10_500, {
        variables: [...attempts(MOST_PAGES + 1), scoped("late", newer)],
        walk: { gone: [pollKey(1)] },
        lookups: [
          {
            route: `GET /element-instances/${newer}`,
            answer: problem(404, "NOT_FOUND", "missing"),
          },
        ],
      })

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.variables.map((each) => each.scope)).toEqual([
        POLL,
        { kind: "instance" },
        ...polls(MOST_PAGES - 1),
        { kind: "instance" },
      ])
      expect(lookedUp(camunda)).toEqual([newer])
      expect(walksOf(camunda)).toBe(1)
    })

    test("fail the read where the walk fails, as a failed lookup did", async () => {
      const { reader } = historyOf(10_500, {
        variables: attempts(MOST_PAGES + 1),
        walk: { answer: problem(500, "INTERNAL_SERVER_ERROR", "The search failed.") },
        fails: true,
      })

      await expect(reader.read(InstanceId("1"))).rejects.toMatchObject({
        failure: { status: 500, detail: "The search failed." },
      })
    })

    test("are looked up by key where no more lie deep in the history than the walk has pages", async () => {
      const deep = Array.from({ length: MOST_PAGES }, (_, index) => MIDWAY + index)
      const { camunda, reader } = historyOf(20_000, {
        variables: attempts(MOST_PAGES, MIDWAY),
        lookups: deep.map((index) => ({
          route: `GET /element-instances/${pollKey(index)}`,
          answer: poll(index),
        })),
      })

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.variables.map((each) => each.scope)).toEqual(polls(MOST_PAGES))
      expect(lookedUp(camunda).toSorted()).toEqual(deep.map((index) => pollKey(index)))
      expect(walksOf(camunda)).toBe(0)
    })

    test("walk up to the page that holds the last where one more lies deep in the history", async () => {
      const { camunda, reader } = historyOf(20_000, {
        variables: attempts(MOST_PAGES + 1, MIDWAY),
        walk: {},
      })

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.variables.map((each) => each.scope)).toEqual(polls(MOST_PAGES + 1))
      expect(lookedUp(camunda)).toEqual([])
      expect(walksOf(camunda)).toBe(19)
    })
  },
)
