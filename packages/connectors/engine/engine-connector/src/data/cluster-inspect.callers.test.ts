/**
 * `engine_inspect_process_instance` on a Camunda 8 cluster (#841 M1): a cluster hands a called
 * instance its caller's business id, so a business key matches an order and each instance it
 * called. A selection takes the matches no other match called: an order and the label it called
 * select the order, with `latest` too though the label started after it, while the label's process
 * alone, which the order's does not match, selects the label. Where the cluster holds more matches
 * than it handed over, the callers past them that match too are asked, a level of calls a read, and
 * the one candidate left proves nothing, so it is named with `more`. That refusal, and `latest`'s
 * where another match called each of its 11, say what happened and offer the candidate's id or a
 * process, never `latest` again.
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

  it("takes the order with latest, though the label it called started after it", async () => {
    const { inspect, asked } = await clusterOf(ORDER, LABEL)
    expect(await inspect({ businessKey: "B-1", latest: true })).toMatchObject({ id: "10" })
    expect(asked()).toEqual([{ businessKey: "B-1", limit: 11 }])
  })

  it("selects the label by its process, which the order it was called by does not match", async () => {
    const { inspect } = await clusterOf(ORDER, LABEL)
    expect(await inspect({ processDefinitionKey: "pulse-label" })).toMatchObject({ id: "11" })
    expect(
      await inspect({ businessKey: "B-1", processDefinitionKey: "pulse-label", latest: true }),
    ).toMatchObject({ id: "11" })
  })

  it("names the orders a business key matches, not the instances they called", async () => {
    const { inspect } = await clusterOf(ORDER, LABEL, instance(20, "pulse-order", 2))
    const { error } = await inspect({ businessKey: "B-1" })
    expect(error).toContain('[AMBIGUOUS_SELECTION] businessKey "B-1" matches 2 process instances')
    expect(listed(error)).toEqual(["20", "10"])
  })

  it("asks for the callers past the matches handed over, a level of calls a read", async () => {
    // The order called a batch, which called 12 labels: the 11 newest fill a page.
    const labels = Array.from({ length: 12 }, (_, n) => instance(100 + n, "pulse-label", 2 + n, 11))
    const { inspect, asked } = await clusterOf(ORDER, instance(11, "pulse-batch", 1, 10), ...labels)
    const { error } = await inspect({ businessKey: "B-1" })
    // Says why one candidate proves nothing, and never offers latest, which takes it or refuses.
    expect(error).toBe(
      '[AMBIGUOUS_SELECTION] businessKey "B-1" matches more than 1 process instances: every ' +
        "match read is the one candidate or an instance it called, which carries its business " +
        "key, and the cluster holds more matches, so pass the candidate's id as " +
        `processInstanceId or narrow with processDefinitionKey. ${ORDER_LISTED}`,
    )
    expect(asked()).toEqual([
      { businessKey: "B-1", lifecycle: "running", limit: 11 },
      { businessKey: "B-1", lifecycle: "ended", limit: 11 },
      { businessKey: "B-1", instanceIds: ["11"], limit: 1 },
      { businessKey: "B-1", instanceIds: ["10"], limit: 1 },
    ])
  })

  it("with latest, takes the newest match no other match called, or names those past its 11", async () => {
    const labels = Array.from({ length: 12 }, (_, n) => instance(100 + n, "pulse-label", 2 + n, 10))
    const newer = instance(30, "pulse-order", 20)
    expect(
      await (
        await clusterOf(ORDER, ...labels, newer)
      ).inspect({ businessKey: "B-1", latest: true }),
    ).toMatchObject({ id: "30" })
    const { inspect, asked } = await clusterOf(ORDER, ...labels)
    const { error } = await inspect({ businessKey: "B-1", latest: true })
    // Says why latest takes none of its 11, and never offers latest again.
    expect(error).toBe(
      '[AMBIGUOUS_SELECTION] businessKey "B-1" matches more than 1 process instances: each of ' +
        "the 11 most recently started is an instance a candidate called, which carries its " +
        "business key, so pass the candidate's id as processInstanceId or narrow with " +
        `processDefinitionKey. ${ORDER_LISTED}`,
    )
    expect(asked()).toEqual([
      { businessKey: "B-1", limit: 11 },
      { businessKey: "B-1", instanceIds: ["10"], limit: 1 },
    ])
  })
})
