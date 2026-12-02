/**
 * The same numbers on every surface (D2): the cockpit's instance list on a Camunda 8 cluster (#767,
 * slice C3) lists and counts what the model's list (`engine_get_screen` `instances`, the web app's
 * list over one builder) lists and counts of the same instances over the same reads. c8-core's
 * recorded status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9) served on
 * loopback and read over the server's own Camunda 8 wire at the recording's instant
 * (recorded-cluster.test-support.ts): pulse-order's list across its versions and the whole
 * cluster's, its All chip (running), its With incident chip and its search by a whole business key.
 * Its rows are the model's rows of the chip's scope, in their order, each naming its process,
 * version, incident and start; its counts are the model's counts of running and with incident, its
 * total the chip's; the suspended count is null, as Pulse does not count a cluster's suspension.
 * Where the cluster's search stopped counting (`capped`), a running count stays exact on both, as
 * the cluster's statistics count it, and a count of a search by business key, which no statistics
 * hold, is a lower bound on the list exactly where it is on the model's.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import type { EngineInstanceListData } from "@miragon/pulse-screens"
import type { ProcessInstancesData } from "../../view-models.js"
import {
  INSTANCE_LISTS,
  type ListAsked,
  readInstances,
} from "../../lib/core-adapter/c8-cockpit-reads.test-support.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
  filterOf,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

/** A list's name in a test's title. */
const named = ({ processDefinitionKey, withIncidents, search }: ListAsked) =>
  [processDefinitionKey ?? "the whole cluster", withIncidents && "with incident", search]
    .filter(Boolean)
    .join(", ")

/** The list, held to the model's list of the same scope over the same reads. */
function holdList(
  asked: ListAsked,
  list: ProcessInstancesData,
  screen: EngineInstanceListData,
): void {
  const scope = asked.withIncidents === true ? "withIncident" : "running"
  const { counts } = screen
  const stopped = new Set(counts?.atLeast ?? [])
  expect(
    list.instances.map((row) => [
      row.id,
      row.businessKey,
      row.processDefinitionKey,
      row.version,
      row.hasIncident,
      row.startTime,
    ]),
  ).toEqual(
    screen.rows.map((row) => [
      row.id,
      row.businessKey ?? null,
      row.definition.bpmnProcessId,
      row.definition.version,
      row.hasIncident,
      row.startedAt ?? null,
    ]),
  )
  expect(list).toMatchObject({
    processDefinitionKey: asked.processDefinitionKey ?? null,
    totalCount: counts?.[scope],
    allCount: counts?.running,
    withIncidentCount: counts?.withIncident,
    suspendedCount: null,
    returnedCount: screen.rows.length,
    next: screen.next,
  })
  expect(list.filters.search).toBe(asked.search)
  expect(new Set(list.atLeast ?? [])).toEqual(
    new Set([
      ...(stopped.has(scope) ? ["totalCount"] : []),
      ...(stopped.has("running") ? ["allCount"] : []),
      ...(stopped.has("withIncident") ? ["withIncidentCount"] : []),
    ]),
  )
}

describe("the cockpit's instance list on the recorded cluster: the model's list's rows and counts", () => {
  it.each(INSTANCE_LISTS.map((asked) => [named(asked), asked] as const))(
    "%s",
    async (_name, asked) => {
      const { engine, read } = await bootRecordedCluster()
      const { list, screen } = await readInstances(read, asked)
      holdList(asked, list, screen)
      expect(list).not.toHaveProperty("atLeast")
      expect(engine.unanswered).toEqual([])
    },
  )

  it("lists the kit world's running orders, ORD-1001, ORD-1002 and ORD-2001, one with its incident", async () => {
    const { read } = await bootRecordedCluster()
    const { list } = await readInstances(read, { processDefinitionKey: "pulse-order" })
    expect([list.totalCount, list.allCount, list.withIncidentCount]).toEqual([3, 3, 1])
    expect(list.instances.map(({ businessKey }) => businessKey).sort()).toEqual([
      "ORD-1001",
      "ORD-1002",
      "ORD-2001",
    ])
    const whole = await readInstances(read, {})
    expect(whole.list.allCount).toBe(5)
    const searched = await readInstances(read, { search: "ORD-1002" })
    expect(searched.list.instances.map(({ businessKey }) => businessKey)).toEqual(["ORD-1002"])
    expect([searched.list.allCount, searched.list.withIncidentCount]).toEqual([1, 1])
  })
})

/** Whether `recorded` counts running instances (a search of no row), by a business key or not. */
const runningCount = (byBusinessKey: boolean) => (recorded: RecordedAnswer) => {
  const filter = filterOf(recorded)
  return (
    recorded.path === "/v2/process-instances/search" &&
    (recorded.body as { page?: { limit?: number } }).page?.limit === 0 &&
    JSON.stringify(filter.endDate) === JSON.stringify({ $exists: false }) &&
    (filter.businessId !== undefined) === byBusinessKey
  )
}

const [plain, searched] = [false, true].map((search) =>
  INSTANCE_LISTS.filter((asked) => (asked.search !== undefined) === search).map(
    (asked) => [named(asked), asked] as const,
  ),
)

describe("a lower bound on the recorded cluster: where the cluster's search stopped counting", () => {
  it.each(plain)(
    "%s: exact on both, as the cluster's statistics count it",
    async (_name, asked) => {
      const { engine, read } = await bootRecordedCluster(capped(runningCount(false)))
      const { list, screen } = await readInstances(read, asked)
      holdList(asked, list, screen)
      expect(list).not.toHaveProperty("atLeast")
      const uncapped = await readInstances((await bootRecordedCluster()).read, asked)
      expect([list.allCount, list.withIncidentCount]).toEqual([
        uncapped.list.allCount,
        uncapped.list.withIncidentCount,
      ])
      expect(engine.unanswered).toEqual([])
    },
  )

  it.each(searched)(
    "%s: at least as many, exactly where the model's list says so",
    async (_name, asked) => {
      const { engine, read } = await bootRecordedCluster(capped(runningCount(true)))
      const { list, screen } = await readInstances(read, asked)
      holdList(asked, list, screen)
      expect(new Set(list.atLeast)).toEqual(
        new Set(["totalCount", "allCount", "withIncidentCount"]),
      )
      expect(engine.unanswered).toEqual([])
    },
  )
})
