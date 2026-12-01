import {
  BpmnProcessId,
  ElementId,
  type IncidentFilter,
  PageCursor,
} from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { type FakePort, type Route, turningTies } from "../testing/fake-port.js"
import { ROOT, searchOver, secondsBefore } from "../testing/incident-search.test-support.js"
import type { IncidentSearch } from "./incident-search.js"

// The search over one process's versions (F17b of #689), beyond the contract: a process, a key in
// one tenant whose key holds others, is searched by its versions' ids, so another tenant's
// incidents are never read, the versions' lists merged under one cursor.

const ASSESS = "Activity_Assess"
const BODY = `${ASSESS}#multiInstanceBody`
const NORTH_1 = "order:1:north"
const NORTH_2 = "order:2:north"
const SOUTH = "order:3:south"
const VERSIONS = [
  { id: NORTH_1, key: "order", version: 1, tenantId: "north" },
  { id: NORTH_2, key: "order", version: 2, tenantId: "north" },
  { id: SOUTH, key: "order", version: 1, tenantId: "south" },
]

const AT_ASSESS: IncidentFilter = { elementId: ElementId(ASSESS) }

/** A root incident `id` of `version` at `activityId`, raised `seconds` before ROOT. */
function rootAt(version: string, activityId: string, id: string, seconds: number) {
  return {
    ...ROOT,
    id,
    activityId,
    processDefinitionId: version,
    rootCauseIncidentId: id,
    incidentTimestamp: secondsBefore(seconds),
  }
}

type Row = ReturnType<typeof rootAt>

/**
 * An engine answering the incidents by a version's id and an activity id, each list's ties turned
 * on every request, and the versions by their ids.
 */
function engineOf(rows: readonly Row[]): {
  readonly port: FakePort
  readonly search: IncidentSearch
} {
  const lists = new Map<string, Route>()
  const listOf = (version: string | undefined, activityId: string | undefined): Route => {
    const at = JSON.stringify([version ?? "*", activityId ?? "*"])
    const known = lists.get(at)
    if (known !== undefined) return known
    const listed = rows.filter(
      (row) =>
        (version === undefined || row.processDefinitionId === version) &&
        (activityId === undefined || row.activityId === activityId),
    )
    const route = turningTies(listed, (row) => row.incidentTimestamp)
    lists.set(at, route)
    return route
  }
  return searchOver(
    (input) => listOf(input.query.processDefinitionId, input.query.activityId)(input),
    VERSIONS,
  )
}

const idsOf = (page: {
  readonly items: readonly { readonly incident: { readonly id: string } }[]
}) => page.items.map(({ incident }) => incident.id)

const callsOf = (port: FakePort, operationId: string) =>
  port.calls.filter((call) => call.operationId === operationId).map(({ input }) => input.query)

/** Every page of the versions from the first on, at most 100: the ids of each, and their cursors. */
async function walk(search: IncidentSearch, versions: readonly string[], limit: number) {
  const pages: string[][] = []
  let after: PageCursor | undefined
  do {
    const page = await search.searchWithRows(
      AT_ASSESS,
      after === undefined ? { limit } : { limit, after },
      versions,
    )
    pages.push(idsOf(page))
    after = page.next
  } while (after !== undefined && pages.length < 100)
  return pages
}

// North's two versions hold three root incidents at the element and one at its body; south's
// version, the same key in another tenant, holds newer ones.
const NORTH = [
  rootAt(NORTH_2, ASSESS, "inc-n0", 10),
  rootAt(NORTH_1, BODY, "inc-n1", 11),
  rootAt(NORTH_1, ASSESS, "inc-n2", 12),
  rootAt(NORTH_2, ASSESS, "inc-n3", 13),
]
const BUSY_SOUTH = Array.from({ length: 5 }, (_, n) => rootAt(SOUTH, ASSESS, `inc-s${n}`, n))

describe("IncidentSearch.searchWithRows over one process's versions", () => {
  it("reads each version by its id, never the key, merges them newest first and reads the versions once", async () => {
    const { port, search } = engineOf([...NORTH, ...BUSY_SOUTH])

    const page = await search.searchWithRows(AT_ASSESS, { limit: 10 }, [NORTH_1, NORTH_2])

    expect(idsOf(page)).toStrictEqual(["inc-n0", "inc-n1", "inc-n2", "inc-n3"])
    expect(page.items.map(({ incident }) => incident.definition.id)).toStrictEqual([
      NORTH_2,
      NORTH_1,
      NORTH_1,
      NORTH_2,
    ])
    expect(page.next).toBeUndefined()
    const asked = callsOf(port, "getIncidents").map((query) => [
      query.processDefinitionId,
      query.processDefinitionKeyIn,
      query.activityId,
    ])
    expect(asked).toStrictEqual([
      [NORTH_1, undefined, ASSESS],
      [NORTH_1, undefined, BODY],
      [NORTH_2, undefined, ASSESS],
      [NORTH_2, undefined, BODY],
    ])
    // Both versions in one read, with the first a row names.
    expect(callsOf(port, "getProcessDefinitions")).toStrictEqual([
      expect.objectContaining({ processDefinitionIdIn: `${NORTH_1},${NORTH_2}` }),
    ])
  })

  it("lists every incident once, in order, where the versions' lists tie and turn", async () => {
    const tied = [0, 0, 0, 1, 1, 2].flatMap((seconds, n) => [
      rootAt(NORTH_1, ASSESS, `inc-${n}a`, seconds),
      rootAt(NORTH_2, n % 2 === 0 ? BODY : ASSESS, `inc-${n}b`, seconds),
    ])
    const order = [...tied]
      .sort((left, right) =>
        left.incidentTimestamp === right.incidentTimestamp
          ? left.id.localeCompare(right.id)
          : right.incidentTimestamp.localeCompare(left.incidentTimestamp),
      )
      .map((row) => row.id)

    for (const limit of [1, 2, 3, 5, 20]) {
      const pages = await walk(engineOf(tied).search, [NORTH_1, NORTH_2], limit)

      expect(pages.flat(), `pages of ${limit}`).toStrictEqual(order)
      expect(pages.slice(0, -1).every((ids) => ids.length === limit)).toBe(true)
    }
  })

  it("names each version's places in its cursor, a version read to its end left out", async () => {
    const { search } = engineOf(NORTH)

    const first = await search.searchWithRows(AT_ASSESS, { limit: 2 }, [NORTH_1, NORTH_2])

    expect(idsOf(first)).toStrictEqual(["inc-n0", "inc-n1"])
    expect(first.next).toBe("order%3A1%3Anorth=0,-;order%3A2%3Anorth=1,-")
    const after = PageCursor(first.next ?? "")
    const second = await search.searchWithRows(AT_ASSESS, { limit: 2, after }, [NORTH_1, NORTH_2])
    expect(second.items.map(({ row }) => row)).toStrictEqual([NORTH[2], NORTH[3]])
    expect(second.next).toBeUndefined()
  })

  it("goes on in the versions its cursor names that are still named, never in one named since", async () => {
    const { port, search } = engineOf([...NORTH, rootAt(SOUTH, ASSESS, "inc-s", 20)])
    const first = await search.searchWithRows(AT_ASSESS, { limit: 2 }, [NORTH_1, NORTH_2])
    const after = PageCursor(first.next ?? "")
    const before = callsOf(port, "getIncidents").length

    const page = await search.searchWithRows(AT_ASSESS, { limit: 5, after }, [NORTH_2, SOUTH])

    expect(idsOf(page)).toStrictEqual(["inc-n3"])
    const asked = callsOf(port, "getIncidents").slice(before)
    expect(asked.map((query) => query.processDefinitionId)).toEqual([NORTH_2])
  })

  it("reads one list per version without an element, its place alone in the cursor", async () => {
    const { port, search } = engineOf(NORTH)

    const first = await search.searchWithRows({}, { limit: 3 }, [NORTH_1, NORTH_2])

    expect(idsOf(first)).toStrictEqual(["inc-n0", "inc-n1", "inc-n2"])
    expect(first.next).toBe("order%3A2%3Anorth=1")
    expect(callsOf(port, "getIncidents").map((query) => query.activityId)).toEqual([
      undefined,
      undefined,
    ])
    const after = PageCursor(first.next ?? "")
    const second = await search.searchWithRows({}, { limit: 3, after }, [NORTH_1, NORTH_2])
    expect(idsOf(second)).toStrictEqual(["inc-n3"])
  })

  it("reads no version where the versions' lists hold no incident of the contract", async () => {
    const copy = { ...rootAt(NORTH_1, ASSESS, "inc-copy", 1), rootCauseIncidentId: "inc-called" }
    const { port, search } = engineOf([copy])

    const page = await search.searchWithRows(AT_ASSESS, { limit: 5 }, [NORTH_1, NORTH_2])

    expect(page).toStrictEqual({ items: [] })
    expect(callsOf(port, "getProcessDefinitions")).toStrictEqual([])
  })

  it("reads nothing for a process whose versions hold none", async () => {
    const { port, search } = engineOf(BUSY_SOUTH)

    const page = await search.searchWithRows(AT_ASSESS, { limit: 5 }, [])

    expect(page).toStrictEqual({ items: [] })
    expect(port.calls).toStrictEqual([])
  })

  it.each([
    "0,-",
    "-",
    "order%3A1%3Anorth",
    "order%3A1%3Anorth=0",
    "order%3A1%3Anorth=0,-,1",
    "=0,-",
    "%E0%A4%A=0,-",
    "order%3A1%3Anorth=0,-=1",
    "order%3A1%3Anorth=0,-;order%3A1%3Anorth=1,-",
  ])(
    "fails the cursor %j as no cursor of a process's paging, before anything is read",
    async (after) => {
      const { port, search } = engineOf(NORTH)

      await expect(
        search.searchWithRows(AT_ASSESS, { limit: 5, after: PageCursor(after) }, [NORTH_1]),
      ).rejects.toThrow(new RangeError(`"${after}" is not a page cursor of this engine`))
      expect(port.calls).toStrictEqual([])
    },
  )

  it("fails a process's cursor in the search of its key", async () => {
    const { port, search } = engineOf(NORTH)
    const atKey = { ...AT_ASSESS, bpmnProcessId: BpmnProcessId("order") }

    await expect(
      search.searchWithRows(atKey, { limit: 5, after: PageCursor("order%3A1%3Anorth=0,-") }),
    ).rejects.toThrow(RangeError)
    expect(port.calls).toStrictEqual([])
  })
})
