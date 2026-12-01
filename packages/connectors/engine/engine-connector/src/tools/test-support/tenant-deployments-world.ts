/**
 * The kit's world with its tenants' deployments alone: `FakeWorld.seedWithTenants` without the
 * instances of the tenant world (one failing label in pulse-north, one on each version in
 * pulse-south), for the counts a test runs in the tenants itself, each run its own.
 */

import { FakeWorld } from "@miragon/pulse-engine-core/testing"

/** The kit's world with its tenants' deployments, none of the tenant world's instances running. */
export function tenantDeploymentsWorld(): ReturnType<typeof FakeWorld.seedWithTenants> {
  const seeded = FakeWorld.seedWithTenants()
  const own = new Set<string>(Object.values(seeded.tenantWorld.instanceIds))
  const { state } = seeded
  return {
    ...seeded,
    state: {
      ...state,
      instances: state.instances.filter(({ summary }) => !own.has(summary.id)),
      incidents: state.incidents.filter(({ incident }) => !own.has(incident.instanceId)),
    },
  }
}
