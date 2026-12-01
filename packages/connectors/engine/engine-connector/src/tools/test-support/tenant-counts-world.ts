/**
 * The kit's world with its tenants' deployments (`tenantDeploymentsWorld`), where pulse-label runs
 * in more than one tenant: the label instance without a tenant (the one pulse-dispatch called, its
 * incident at the label's render task) run again in a tenant's version, with its incident or
 * waiting there without one, so a key's counts fold the tenants and a tenant's stay its own, each
 * run the test's alone.
 */

import {
  type DefinitionRef,
  IncidentId,
  InstanceId,
  IsoTimestamp,
} from "@miragon/pulse-engine-core"
import { WORLD_PROCESS } from "@miragon/pulse-engine-core/testing"
import type { ClusterWorld } from "./cluster-counts.js"
import { tenantDeploymentsWorld } from "./tenant-deployments-world.js"

type TenantVersion = "north/label@1" | "south/label@1" | "south/label@2"

/** How the label instance runs again in a tenant's version: with its incident or waiting. */
export interface LabelRun {
  readonly version: TenantVersion
  readonly withIncident: boolean
  /** When its incident was raised: the original's unless named. */
  readonly raisedAt?: string
}

type Instance = ClusterWorld["instances"][number]
type RaisedIncident = ClusterWorld["incidents"][number]

/** The instance run again as `id` in the version `ref`, a root instance of its own. */
function instanceIn(instance: Instance, ref: DefinitionRef, id: string, withIncident: boolean) {
  const { state } = instance.summary
  return {
    summary: { id: InstanceId(id), definition: ref, state, hasIncident: withIncident },
    activeElementIds: instance.activeElementIds,
    waitStates: [],
    variables: [],
  }
}

/** The incident raised again on the instance `id` in the version `ref`. */
function incidentIn(raised: RaisedIncident, ref: DefinitionRef, id: string, raisedAt?: string) {
  return {
    ...raised,
    incident: {
      ...raised.incident,
      id: IncidentId(`${id}-incident`),
      instanceId: InstanceId(id),
      definition: ref,
      createdAt: raisedAt === undefined ? raised.incident.createdAt : IsoTimestamp(raisedAt),
    },
  }
}

/** The world with the label instance without a tenant run again as `runs` say. */
export function tenantCountsWorld(runs: readonly LabelRun[]): ClusterWorld {
  const { state, tenantWorld } = tenantDeploymentsWorld()
  const label = state.instances.find(
    ({ summary }) =>
      summary.definition.bpmnProcessId === WORLD_PROCESS.label &&
      summary.definition.tenantId === null,
  )
  const raised = state.incidents.find(({ incident }) => incident.instanceId === label?.summary.id)
  if (label === undefined || raised === undefined) throw new Error("The world runs no label.")
  const refOf = (version: TenantVersion) =>
    state.definitions.find(({ ref }) => ref.id === tenantWorld.definitionIds[version])?.ref ??
    label.summary.definition
  const instances = runs.map((run, index) =>
    instanceIn(label, refOf(run.version), `label-run-${index}`, run.withIncident),
  )
  const incidents = runs.flatMap((run, index) =>
    run.withIncident
      ? [incidentIn(raised, refOf(run.version), `label-run-${index}`, run.raisedAt)]
      : [],
  )
  return {
    ...state,
    instances: [...state.instances, ...instances],
    incidents: [...state.incidents, ...incidents],
  }
}
