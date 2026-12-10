/**
 * A cluster incident's remedy in the cockpit (#842 S6): the contract's retry where c8-core's rule
 * says the retry takes the incident (`clusterRecovery`, `IncidentTypes.retried`), the rule
 * `C8Commands.retryIncident` reads: an incident of a job that ran out of retries, which names its
 * job; none for any other (an `UNHANDLED_ERROR_EVENT` names a job too, and the retry refuses it),
 * none for one that names no job, and none for a root incident in a called instance, whose own
 * instance offers it. Over the kit's world, its incidents' types patched per case, through the
 * instance feed and an activity's incidents (`engine_activity_incidents_data`).
 */

import { describe, expect, it } from "vitest"
import type {
  Incident,
  IncidentFilter,
  InstanceDetail,
  PageRequest,
} from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT } from "@miragon/pulse-engine-core/testing"
import { clusterRecovery } from "../../lib/engine/cluster-recovery.js"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_ACTIVITY_INCIDENTS_DATA, ENGINE_INSTANCE_DETAIL_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { ActivityIncidentsData, InstanceDetailData } from "../../view-models.js"

const RETRY = { action: "retry-incident" }

/** The incident as a cluster names it: of `type`, its job named or not. */
function typed(incident: Incident, type: string, job = true): Incident {
  const { job: named, ...rest } = incident
  return { ...rest, type, ...(job && named !== undefined ? { job: named } : {}) }
}

/** An activity's incidents on the world whose every incident is of `type`. */
async function activityIncidentsOf(type: string, job = true) {
  const world = worldRuntime()
  const runtime = () =>
    worldRuntime({
      searchIncidents: async (filter: IncidentFilter, page: PageRequest) => {
        const found = await world.searchIncidents(filter, page)
        return { ...found, items: found.items.map((one) => typed(one, type, job)) }
      },
    })
  const data = await clusterServer(runtime).call(ENGINE_ACTIVITY_INCIDENTS_DATA, {
    processDefinitionKey: "pulse-order",
    activityId: WORLD_ELEMENT.chargePayment,
  })
  return (data as unknown as ActivityIncidentsData).incidents
}

/** The instance feed of `instance` on the world whose every incident is of `type`. */
async function instanceIncidentsOf(instance: string, type: string) {
  const world = worldRuntime()
  const runtime = () =>
    worldRuntime({
      getInstanceDetail: async (id) => {
        const detail = await world.getInstanceDetail(id)
        if (detail === undefined) return undefined
        const incidents = detail.incidents.map((one) => typed(one, type))
        return { ...detail, incidents } satisfies InstanceDetail
      },
    })
  const data = await clusterServer(runtime).call(ENGINE_INSTANCE_DETAIL_DATA, {
    processInstanceId: instance,
  })
  return (data as unknown as InstanceDetailData).incidents
}

const OUT_OF_RETRIES = [
  "JOB_NO_RETRIES",
  "EXECUTION_LISTENER_NO_RETRIES",
  "TASK_LISTENER_NO_RETRIES",
  "AD_HOC_SUB_PROCESS_NO_RETRIES",
]

describe("a cluster incident's remedy", () => {
  it.each(OUT_OF_RETRIES)("is the contract's retry for %s, which names its job", (type) => {
    expect(clusterRecovery({ type, job: { id: "2251799813685260" } })).toEqual(RETRY)
    expect(clusterRecovery({ type })).toBeNull()
  })

  it.each(["UNHANDLED_ERROR_EVENT", "IO_MAPPING_ERROR", "CALLED_ELEMENT_ERROR", "failedJob"])(
    "is none for %s, which the retry refuses",
    (type) => {
      expect(clusterRecovery({ type, job: { id: "2251799813685260" } })).toBeNull()
    },
  )

  it("reaches an activity's rows: the retry where it takes the incident, else none", async () => {
    expect((await activityIncidentsOf("JOB_NO_RETRIES")).map((row) => row.recovery)).toEqual([
      RETRY,
    ])
    for (const rows of [
      await activityIncidentsOf("UNHANDLED_ERROR_EVENT"),
      await activityIncidentsOf("JOB_NO_RETRIES", false),
    ]) {
      expect(rows.map((row) => row.recovery)).toEqual([null])
    }
  })

  it("reaches an instance's own incident, never one in the instance it called", async () => {
    const own = await instanceIncidentsOf("fake-label-of-DSP-3001", "JOB_NO_RETRIES")
    expect(own.map((row) => row.recovery)).toEqual([RETRY])
    const called = await instanceIncidentsOf("fake-DSP-3001", "JOB_NO_RETRIES")
    expect(called.map((row) => [row.rootCause?.processInstanceId, row.recovery])).toEqual([
      ["fake-label-of-DSP-3001", null],
    ])
    const refused = await instanceIncidentsOf("fake-label-of-DSP-3001", "UNHANDLED_ERROR_EVENT")
    expect(refused.map((row) => row.recovery)).toEqual([null])
  })
})
