/**
 * `engine_inspect_process_instance` on a Camunda 8 cluster (#841 M1): a cluster hands a called
 * instance its caller's business id, so a business key matches an order and each instance it
 * called, and c8-core's selection takes the matches no other match called, reading on up to 1,000
 * where the first leave it open. Here are the words of its refusals: past them the one candidate
 * left proves nothing, so it is named with `more`; that refusal, and `latest`'s where another match
 * called each of the 1,000, say what happened and offer the candidate's id or a process, never
 * `latest` again.
 */

import { describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  type InstanceFilter,
  InstanceId,
  type InstanceSummary,
  IsoTimestamp,
  type Page,
  PageCursor,
  type PageRequest,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "./cluster-incidents.test-support.js"
import { serverOver } from "./cluster-inspect.test-support.js"

/** Instance `id` of `process` with the business id B-1, started `minute` minutes into the day. */
function instance(id: number, process: string, minute: number, caller?: number): InstanceSummary {
  return {
    id: InstanceId(String(id)),
    definition: {
      id: DefinitionId(`${process}:1`),
      bpmnProcessId: BpmnProcessId(process),
      tenantId: null,
      version: 1,
    },
    state: "running",
    hasIncident: false,
    businessKey: "B-1",
    startedAt: IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 8, minute)).toISOString()),
    ...(caller === undefined ? {} : { parentInstanceId: InstanceId(String(caller)) }),
  }
}

/** Whether `filter` matches `summary`, by the fields a selection asks with. */
function matches(filter: InstanceFilter, summary: InstanceSummary): boolean {
  const lifecycle = summary.state === "running" ? "running" : "ended"
  return (
    (filter.businessKey === undefined || filter.businessKey === summary.businessKey) &&
    (filter.bpmnProcessId === undefined ||
      filter.bpmnProcessId === summary.definition.bpmnProcessId) &&
    (filter.lifecycle === undefined || filter.lifecycle === lifecycle) &&
    (filter.instanceIds === undefined || filter.instanceIds.includes(summary.id))
  )
}

/**
 * A cluster of `instances`, its search the most recently started first, a cursor where it holds
 * more than a page; each instance's detail the kit's order's under that instance's head.
 */
async function clusterOf(...instances: InstanceSummary[]) {
  const searchInstances = vi.fn((filter: InstanceFilter, page: PageRequest) => {
    const found = instances
      .filter((summary) => matches(filter, summary))
      .sort((left, right) => String(right.startedAt).localeCompare(String(left.startedAt)))
    const items = found.slice(0, page.limit)
    const next = found.length > page.limit ? { next: PageCursor(String(page.limit)) } : {}
    return Promise.resolve<Page<InstanceSummary>>({ items, ...next })
  })
  const order = await worldRuntime().getInstanceDetail(InstanceId("fake-ORD-1001"))
  const getInstanceDetail = (id: InstanceId) =>
    Promise.resolve(
      order && { ...order, instance: instances.find((it) => it.id === id) ?? order.instance },
    )
  const { inspect } = serverOver({ searchInstances, getInstanceDetail })
  const asked = () => searchInstances.mock.calls.map(([filter, page]) => ({ ...filter, ...page }))
  return { inspect, asked }
}

const ORDER = instance(10, "pulse-order", 0)
const LABEL = instance(11, "pulse-label", 1, 10)
const labels = (count: number) =>
  Array.from({ length: count }, (_, n) => instance(100 + n, "pulse-label", 2 + n, 10))

/** The ids an ambiguous selection's refusal names. */
const listed = (error = "") =>
  (JSON.parse(error.slice(error.indexOf("[{"))) as Array<{ id: string }>).map(({ id }) => id)

/** The order as the one candidate a refusal names, after Camunda 7's words for the list. */
const ORDER_LISTED =
  "Candidates, running before ended, the most recently started first (running ones without " +
  'startTime last, in engine order): [{"id":"10","key":"pulse-order","version":1,' +
  '"businessKey":"B-1","state":"ACTIVE","startTime":"2026-11-01T08:00:00.000Z"}]'

describe("engine_inspect_process_instance on a cluster: the instances an order called", () => {
  it("selects the order by its business key, which the label it called carries too", async () => {
    const { inspect, asked } = await clusterOf(ORDER, LABEL)
    expect(await inspect({ businessKey: "B-1" })).toMatchObject({ id: "10", businessKey: "B-1" })
    expect(asked()).toEqual([
      { businessKey: "B-1", lifecycle: "running", limit: 11 },
      { businessKey: "B-1", lifecycle: "ended", limit: 11 },
    ])
  })

  it("names the orders a business key matches, not the instances they called", async () => {
    const { inspect } = await clusterOf(ORDER, LABEL, instance(20, "pulse-order", 2))
    const { error } = await inspect({ businessKey: "B-1" })
    expect(error).toContain('[AMBIGUOUS_SELECTION] businessKey "B-1" matches 2 process instances')
    expect(listed(error)).toEqual(["20", "10"])
  })

  it("reads on to the one order among all it called", async () => {
    const { inspect, asked } = await clusterOf(ORDER, ...labels(12))
    expect(await inspect({ businessKey: "B-1" })).toMatchObject({ id: "10" })
    expect(asked().at(-1)).toEqual({ businessKey: "B-1", limit: 1000 })
    expect(await inspect({ businessKey: "B-1", latest: true })).toMatchObject({ id: "10" })
  })

  it("past 1,000 matches says why one candidate proves nothing, and never offers latest", async () => {
    const { inspect } = await clusterOf(ORDER, ...labels(1000))
    const { error } = await inspect({ businessKey: "B-1" })
    expect(error).toBe(
      '[AMBIGUOUS_SELECTION] businessKey "B-1" matches more than 1 process instances: each of ' +
        "the 1,000 matches read is the one candidate or an instance it called, which carries its " +
        "business key, and the cluster holds more matches, so pass the candidate's id as " +
        `processInstanceId or narrow with processDefinitionKey. ${ORDER_LISTED}`,
    )
  })

  it("past 1,000 matches says why latest takes none, and never offers latest again", async () => {
    const { inspect } = await clusterOf(ORDER, ...labels(1000))
    const { error } = await inspect({ businessKey: "B-1", latest: true })
    expect(error).toBe(
      '[AMBIGUOUS_SELECTION] businessKey "B-1" matches more than 1 process instances: each of ' +
        "the 1,000 most recently started is an instance a candidate called, which carries its " +
        "business key, so pass the candidate's id as processInstanceId or narrow with " +
        `processDefinitionKey. ${ORDER_LISTED}`,
    )
  })
})
