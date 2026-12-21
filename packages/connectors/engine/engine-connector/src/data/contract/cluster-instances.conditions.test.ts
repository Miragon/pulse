/**
 * The cockpit's instance list of a Camunda 8 cluster by an exact business key and variable
 * conditions (#980), over the kit's world: its rows and counts are the model's instance list's of
 * the same filter (`engine_get_screen` `instances`, D2); the answer echoes the filter, names the
 * kinds of condition the cluster refuses and the version whose names the dialog offers; a condition
 * of a refused kind is refused before anything is read; a list without a filter asks the cluster as
 * before, naming no variables.
 */

import { describe, expect, it } from "vitest"
import type { InstanceFilter, ProcessRuntime } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

type Data = Record<string, unknown> & {
  instances: Array<{ id: string }>
  filters: Record<string, unknown>
}

const PROCESS = { processDefinitionKey: "pulse-order" }

const REVIEW = [{ name: "route", operator: "equals", value: "review" }]

/** The runtime of the kit's world, the filters of its instance searches and counts kept. */
function spied() {
  const filters: InstanceFilter[] = []
  const make = (): ProcessRuntime => {
    const base = worldRuntime()
    return worldRuntime({
      // As a cluster's runtime answers it (c8-core's C8Runtime).
      refusedVariableConditions: () => ["ordering", "date"],
      searchInstances: (filter, page) => {
        filters.push(filter)
        return base.searchInstances(filter, page)
      },
      countInstances: (filter) => {
        filters.push(filter)
        return base.countInstances(filter)
      },
    })
  }
  return { filters, server: clusterServer(make) }
}

describe("the instance list of a Camunda 8 cluster by variable conditions", () => {
  it("lists and counts as the model's instance list of the same conditions", async () => {
    const { server, filters } = spied()
    const [list, screen] = await Promise.all([
      server.call(ENGINE_PROCESS_INSTANCES_DATA, { ...PROCESS, variables: REVIEW }),
      server.call(ENGINE_GET_SCREEN, {
        screen: "instances",
        scope: "running",
        ...PROCESS,
        variables: REVIEW,
      }),
    ])
    const data = list as Data
    const shown = screen.data as { rows: Array<{ id: string }>; counts: Record<string, number> }
    expect(data.instances.length).toBeGreaterThan(0)
    expect(data.instances.map(({ id }) => id)).toEqual(shown.rows.map(({ id }) => id))
    expect(data).toMatchObject({
      allCount: shown.counts.running,
      withIncidentCount: shown.counts.withIncident,
      suspendedCount: null,
    })
    expect(data.filters.variables).toEqual(REVIEW)
    expect(filters.some((filter) => filter.variables !== undefined)).toBe(true)
  })

  it("narrows by the conditions: a value no instance holds lists none", async () => {
    const { server } = spied()
    const data = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      ...PROCESS,
      variables: [{ name: "route", operator: "equals", value: "nowhere" }],
    })) as Data
    expect(data.instances).toEqual([])
  })

  it("echoes an exact business key", async () => {
    const { server } = spied()
    const data = (await server.call(ENGINE_PROCESS_INSTANCES_DATA, {
      ...PROCESS,
      businessKey: "no-such-key",
    })) as Data
    expect(data.filters.businessKey).toBe("no-such-key")
    expect(data.instances).toEqual([])
  })

  it.each([
    ["greater than", [{ name: "amount", operator: "greaterThan", value: "100" }]],
    ["a date", [{ name: "dueAt", operator: "equals", value: "2026-03-15T10:00:00Z", as: "date" }]],
  ])("refuses %s before anything is read", async (_, variables) => {
    const { server, filters } = spied()
    const result = await server.result(ENGINE_PROCESS_INSTANCES_DATA, { ...PROCESS, variables })
    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toMatch(/^\[REFUSED_CONDITION\] /)
    expect(filters).toEqual([])
  })

  it("asks the cluster as before without a filter, naming no variables", async () => {
    const { server, filters } = spied()
    await server.call(ENGINE_PROCESS_INSTANCES_DATA, PROCESS)
    expect(filters.length).toBeGreaterThan(0)
    for (const filter of filters) expect(filter).not.toHaveProperty("variables")
    expect(filters.every((filter) => filter.businessKey === undefined)).toBe(true)
  })
})

describe("engine_open_cockpit's instance list by a filter", () => {
  it("opens the list by the business key and conditions it names, its facts naming them", async () => {
    const { server, filters } = spied()
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, {
      view: "process-instances",
      ...PROCESS,
      businessKey: "ORD-2001",
      variables: REVIEW,
    })
    expect(facts).toMatchObject({
      view: "process-instances",
      businessKey: "ORD-2001",
      variables: REVIEW,
    })
    expect(filters.length).toBeGreaterThan(0)
    for (const filter of filters) {
      expect(filter).toMatchObject({
        businessKey: "ORD-2001",
        variables: expect.any(Array) as unknown,
      })
    }
  })

  it("names no filter in its facts where it opens without one", async () => {
    const { server } = spied()
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, { view: "process-instances", ...PROCESS })
    expect(facts).not.toHaveProperty("businessKey")
    expect(facts).not.toHaveProperty("variables")
  })
})
