/**
 * The cockpit's cause view of a Camunda 8 cluster (#767, slice C7): the cause feed and
 * `engine_open_cockpit`'s cause over the engine contract's runtime of a cluster (the kit's fake
 * world, patched per case). Its rows are the cluster's incidents of the element and the type, the
 * newest first; its count the scan's where it holds the whole cause, else the contract's count, a
 * lower bound where the cluster stopped counting or where the count lags behind the cut scan (its
 * rows and one more); by a message signature, which no engine counts by,
 * a count past the scan is null, never the scan's share passed off as the total.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  ElementId,
  type IncidentFilter,
  IncidentCauses,
  type PageRequest,
} from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT } from "@miragon/pulse-engine-core/testing"
import { clusterIncident, searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_CLUSTER_DETAIL_DATA, ENGINE_OPEN_COCKPIT } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { ClusterDetailData } from "../../view-models.js"
import { clusterScanComplete } from "../../widgets/remediation.js"

const CHARGE = { activityId: WORLD_ELEMENT.chargePayment, incidentType: "failedTask" }

/** Two hours after the scan's newest incident (`clusterIncident(0)`), so its last hour is empty. */
const NOW = Date.UTC(2026, 10, 30, 14)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
})

afterEach(() => {
  vi.useRealTimers()
})

/** The cause feed of `args` on a cluster whose runtime `runtime` builds. */
async function causeOf(
  runtime: Parameters<typeof clusterServer>[0],
  args: Record<string, unknown> = CHARGE,
): Promise<ClusterDetailData> {
  const data = await clusterServer(runtime).call(ENGINE_CLUSTER_DETAIL_DATA, args)
  return data as unknown as ClusterDetailData
}

/**
 * A cluster holding `total` open incidents at pulse-order's charge (`clusterIncident`), counting
 * `counted` of them past its scan, each read of the count recorded.
 */
function busyCluster(total: number, counted: { count: number; atLeast?: true }) {
  const search = searchOf(total)
  const count = vi.fn((filter: IncidentFilter) => {
    void filter
    return Promise.resolve(counted)
  })
  const runtime = () =>
    worldRuntime({
      searchIncidents: (_: IncidentFilter, page: PageRequest) => search(page),
      countIncidents: count,
    })
  return { runtime, count }
}

const BUSY = { activityId: "chargePayment", incidentType: "JOB_NO_RETRIES" }

describe("a cause of a Camunda 8 cluster", () => {
  it("lists the element's incidents of the type, whole: counted from the scan, its process and names", async () => {
    const runtime = worldRuntime()
    const [incident] = (
      await runtime.searchIncidents({ elementId: ElementId(CHARGE.activityId) }, { limit: 10 })
    ).items
    const data = await causeOf(() => worldRuntime())
    expect(data).toMatchObject({
      activityId: CHARGE.activityId,
      incidentType: "failedTask",
      messageSignature: null,
      incidentCount: 1,
      scannedIncidentCount: 1,
      lastHourCount: 0,
      firstSeen: incident?.createdAt,
      latestIncident: incident?.createdAt,
      processDefinitionKeys: ["pulse-order"],
      process: { processDefinitionKey: "pulse-order" },
      representativeMessage: incident?.message,
      totalMatching: 1,
      engineId: "c8",
    })
    expect(data.activityName).not.toBeNull()
    expect(data.incidents).toEqual([
      expect.objectContaining({
        incidentId: incident?.id,
        processInstanceId: incident?.instanceId,
        processDefinitionKey: "pulse-order",
        incidentTimestamp: incident?.createdAt,
      }),
    ])
    expect(data).not.toHaveProperty("incidentCountAtLeast")
  })

  it("counts past its scan by the contract's count, a lower bound where the cluster stopped", async () => {
    const { runtime, count } = busyCluster(1_500, { count: 10_000, atLeast: true })
    const data = await causeOf(runtime, BUSY)
    expect(data).toMatchObject({
      incidentCount: 10_000,
      incidentCountAtLeast: true,
      scannedIncidentCount: 1_000,
      // The newest 1,000 span 1,000 s, all two hours ago: the scan reaches past the hour.
      lastHourCount: 0,
      firstSeen: null,
      latestIncident: clusterIncident(0).createdAt,
      totalMatching: 1_000,
    })
    expect(data.incidents).toHaveLength(50)
    expect(count).toHaveBeenCalledOnce()
    expect(count).toHaveBeenCalledWith({
      elementId: ElementId("chargePayment"),
      type: "JOB_NO_RETRIES",
    })
  })

  it.each([900, 1_000])(
    "gives a count past its scan that lags behind it (%i) as the scan's lower bound, never exact",
    async (lagging) => {
      // Incidents resolved between the scan and the count: the cut scan says one more is open.
      const { runtime } = busyCluster(1_500, { count: lagging })
      const data = await causeOf(runtime, BUSY)
      expect(data).toMatchObject({
        incidentCount: 1_001,
        incidentCountAtLeast: true,
        scannedIncidentCount: 1_000,
      })
      // So the hand-off never scopes by the keys of a scan it takes for whole.
      expect(clusterScanComplete(data)).toBe(false)
    },
  )

  it("counts its last hour by the contract where the scan does not reach past it", async () => {
    vi.setSystemTime(Date.UTC(2026, 10, 30, 12, 10))
    const { runtime, count } = busyCluster(5_000, { count: 3_600 })
    const data = await causeOf(runtime, BUSY)
    expect(data).toMatchObject({ incidentCount: 3_600, lastHourCount: 3_600 })
    expect(data).not.toHaveProperty("incidentCountAtLeast")
    expect(count).toHaveBeenCalledTimes(2)
    expect(count.mock.calls[1]?.[0]).toMatchObject({ createdAfter: "2026-11-30T11:10:00.000Z" })
  })

  it("leaves a count by a message past its scan unknown, its scanned share the only figure", async () => {
    const { runtime } = busyCluster(1_500, { count: 1_500 })
    const signature = IncidentCauses.signature(clusterIncident(7).message)
    const data = await causeOf(runtime, { ...BUSY, messageSignature: signature })
    expect(data).toMatchObject({
      messageSignature: signature,
      incidentCount: null,
      scannedIncidentCount: 1_000,
    })
    expect(data).not.toHaveProperty("incidentCountAtLeast")
  })

  it("narrows its list by a part of an id, never its counts", async () => {
    const { runtime } = busyCluster(30, { count: 30 })
    const data = await causeOf(runtime, { ...BUSY, businessKeyLike: "8000012" })
    expect(data.incidents.map(({ processInstanceId }) => processInstanceId)).toEqual(["8000012"])
    expect(data).toMatchObject({ incidentCount: 30, scannedIncidentCount: 30, totalMatching: 1 })
  })

  it("opens in engine_open_cockpit with its lower bound as a fact of its own", async () => {
    const { runtime } = busyCluster(1_500, { count: 10_000, atLeast: true })
    const facts = await clusterServer(runtime).facts(ENGINE_OPEN_COCKPIT, {
      view: "cluster-detail",
      ...BUSY,
    })
    expect(facts).toMatchObject({
      view: "cluster-detail",
      incidentCount: 10_000,
      incidentCountAtLeast: true,
      scannedIncidentCount: 1_000,
      processDefinitionKeys: ["pulse-order"],
    })
  })
})
