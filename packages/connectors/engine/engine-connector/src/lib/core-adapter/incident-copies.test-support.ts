/**
 * The cases of an incident's copy that c7-runtime.engine.test.ts runs on its seeded engine (#767
 * C6), reading only: Camunda 7 copies the incident of the label instance DSP-3001 called up to the
 * call activity it waits at, a row of its own (`rootCauseIncidentId` names the root). The kit's
 * laws cannot name that copy by its id, since no read of the contract lists it, so this case reads
 * it from the engine's own answer and holds the contract's reads to it: no incident by the copy's
 * id, none at the call activity, and a count that walks the search, where the engine's own count of
 * the incidents holds the copy.
 */

import { isRootIncident, rootIdOfCopy } from "@miragon/pulse-c7-core"
import { BpmnProcessId, ElementId, IncidentId } from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT, WORLD_PROCESS } from "@miragon/pulse-engine-core/testing"
import { expect } from "vitest"
import type { ContractSuite } from "./contract-cases.test-support.js"

interface IncidentAnswer {
  readonly id: string
  readonly rootCauseIncidentId: string | null
  readonly activityId: string | null
}

async function engineAnswer<Answer>(url: string): Promise<Answer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`GET ${url}: HTTP ${String(response.status)}`)
  return (await response.json()) as Answer
}

async function copyAtTheCallActivity(suite: ContractSuite): Promise<void> {
  const { url, runtime, world } = suite
  const caller = world.instanceIds["DSP-3001"]
  const rows = await engineAnswer<IncidentAnswer[]>(`${url}/incident?processInstanceId=${caller}`)
  const [copy] = rows.filter((row) => !isRootIncident(row))
  expect(copy).toMatchObject({ activityId: WORLD_ELEMENT.printShippingLabel })
  const root = copy === undefined ? undefined : rootIdOfCopy(copy)
  const atRender = { elementId: ElementId(WORLD_ELEMENT.renderLabel) }
  const [rendered] = (await runtime.searchIncidents(atRender, { limit: 50 })).items

  expect(await runtime.getIncident(IncidentId(copy?.id ?? ""))).toBeUndefined()
  expect(rendered?.id).toBe(root)
  expect(await runtime.getIncident(IncidentId(root ?? ""))).toEqual(rendered)
  const atTheCall = { elementId: ElementId(WORLD_ELEMENT.printShippingLabel) }
  expect(await runtime.searchIncidents(atTheCall, { limit: 50 })).toEqual({ items: [] })
  expect(await runtime.countIncidents(atTheCall)).toEqual({ count: 0 })
  const dispatch = WORLD_PROCESS.dispatch
  const counted = await engineAnswer<{ count: number }>(
    `${url}/incident/count?processDefinitionKeyIn=${dispatch}`,
  )
  expect(counted.count).toBe(1)
  expect(await runtime.countIncidents({ bpmnProcessId: BpmnProcessId(dispatch) })).toEqual({
    count: 0,
  })
}

/** Each case by its name, over the seeded engine. */
export const INCIDENT_COPY_CASES: ReadonlyArray<
  readonly [string, (suite: ContractSuite) => Promise<void>]
> = [
  [
    "contract: a call activity's copy of an incident is no incident by its id, at its element or in a count",
    copyAtTheCallActivity,
  ],
]
