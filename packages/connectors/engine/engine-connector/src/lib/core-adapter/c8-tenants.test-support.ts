/**
 * The kit's tenant world on the connector's Camunda 8 cluster (c8-runtime.engine.test.ts), where a
 * leg runs it with multi-tenancy (`PULSE_C8_TENANCY=multi`, c8-cluster.test-support.ts): its two
 * tenants opened before the read world is seeded, the seeding, the reading and the writing login
 * members of them and of the default tenant, then after every other case the tenant world seeded by c8-core
 * (`C8TenantSeed`) with its instances, one failing label in pulse-north and one on each version in
 * pulse-south, and a claim waiting at its check in pulse-north, so the kit's tenant laws read the
 * instance, incident, job and task filters by tenant over the MCP server's own wire, as the
 * server's lists of a process read them (#767, B7; #841, U1).
 */

import fs from "node:fs"
import { C8TenantSeed, type C8TenantMember } from "@miragon/pulse-c8-core/testing"
import { DefinitionId, InstanceId } from "@miragon/pulse-engine-core"
import {
  type SeededTenantWorld,
  WORLD_TENANT,
  WORLD_TENANT_DEPLOYMENTS,
  WORLD_TENANT_INSTANCES,
  WORLD_TENANT_WAITING,
} from "@miragon/pulse-engine-core/testing"
import { type C8Login, type RunningC8Cluster, seedEngineOf } from "./c8-cluster.test-support.js"

/** A login as a member of a tenant: a user by its name, a client by its id; none unprotected. */
function memberOf(login: C8Login): C8TenantMember[] {
  if (login.type === "basic") return [{ kind: "user", id: login.username }]
  return login.type === "clientCredentials" ? [{ kind: "client", id: login.clientId }] : []
}

function branded<Key extends string, Id>(
  ids: Readonly<Record<Key, string>>,
  brand: (id: string) => Id,
): Record<Key, Id> {
  const entries = Object.entries<string>(ids).map(([key, id]) => [key, brand(id)])
  return Object.fromEntries(entries) as Record<Key, Id>
}

/** A world diagram, read from c8-core's world/ in the repository. */
function worldDiagram(process: string): string {
  const file = new URL(`../../../../../c8/c8-core/world/${process}.bpmn`, import.meta.url)
  return fs.readFileSync(file, "utf8")
}

/** Opens the tenant world's tenants, the seeding, the reading and the writing login members of each. */
export async function openC8Tenants(cluster: RunningC8Cluster): Promise<void> {
  await C8TenantSeed.open(seedEngineOf(cluster.url, cluster.seed), {
    tenants: Object.values(WORLD_TENANT),
    members: [cluster.seed, cluster.reader, cluster.writer].flatMap(memberOf),
  })
}

/** The tenant world with its instances, seeded as the cluster's seeding login, its ids branded. */
export async function seedC8TenantWorld(cluster: RunningC8Cluster): Promise<SeededTenantWorld> {
  const deployments = WORLD_TENANT_DEPLOYMENTS.map(({ alias, process, tenant, version }) => ({
    alias,
    process,
    tenantId: WORLD_TENANT[tenant],
    version,
  }))
  const diagrams = Object.fromEntries(
    deployments.map(({ process }) => [process, worldDiagram(process)]),
  )
  const world = await C8TenantSeed.seed(seedEngineOf(cluster.url, cluster.seed), {
    deployments,
    diagrams,
    instances: WORLD_TENANT_INSTANCES,
    waiting: WORLD_TENANT_WAITING,
  })
  return {
    definitionIds: branded(world.definitionIds, DefinitionId),
    instanceIds: branded(world.instanceIds, InstanceId),
  }
}
