/**
 * The seed of the conformance kit's tenant world (`WORLD_TENANT_DEPLOYMENTS` of
 * @miragon/pulse-engine-core/testing) into a C7 engine of the family: the same keys as the read
 * world, deployed in two tenants, each deployment with its tenant id (`tenant-id`), in the order the
 * plan lists them, so a key deployed twice in one tenant counts its versions there, the instances
 * the plan starts on them to fail (`WORLD_TENANT_INSTANCES`), each in its version's tenant,
 * awaited until each holds its open root incident, and those it starts to wait at a user task
 * (`WORLD_TENANT_WAITING`), each holding its open task once its start answered, since the engine
 * creates the task in the start's own transaction. They run beside the read world, whose
 * engine-wide reads count them, so a harness seeds them after the read laws ran or into an engine
 * of its own; `removeC7Deployments` deletes the deployments again, with whatever ran on them
 * (`cascade`).
 */

import type { C7SeedEngine, C7WorldInstance } from "./c7-world.js"
import { deployed, engineCall, start, undeploy, waitForRootIncidentsOf } from "./seed-calls.js"

/** A deployment of the tenant world: its alias, the process whose diagram it deploys, its tenant. */
export interface C7TenantDeployment<Alias extends string = string> {
  readonly alias: Alias
  readonly process: string
  readonly tenantId: string
}

/**
 * The tenant world: its deployments in order, the diagram text of each process by its name, the
 * instances to start on them, each failing at its one task, and those to start that wait at a user
 * task (none where the plan names none).
 */
export interface C7TenantWorldPlan<
  Alias extends string,
  Instance extends string = never,
  Waiting extends string = never,
> {
  readonly deployments: readonly C7TenantDeployment<Alias>[]
  readonly diagrams: Readonly<Record<string, string>>
  readonly instances?: readonly C7WorldInstance<Instance, NoInfer<Alias>>[]
  readonly waiting?: readonly C7WorldInstance<Waiting, NoInfer<Alias>>[]
}

/**
 * The seeded tenant world: each deployment's definition id by alias, the deployments' ids, and
 * each instance's id by its business key, those that fail and those that wait alike.
 */
export interface C7SeededTenantWorld<Alias extends string, Instance extends string = never> {
  readonly definitionIds: Readonly<Record<Alias, string>>
  readonly deploymentIds: readonly string[]
  readonly instanceIds: Readonly<Record<Instance, string>>
}

/** Deploys the plan's diagrams one by one, each into its tenant; answers the ids by alias. */
async function deployAll<Alias extends string>(
  engine: C7SeedEngine,
  plan: C7TenantWorldPlan<Alias, string, string>,
): Promise<Pick<C7SeededTenantWorld<Alias>, "definitionIds" | "deploymentIds">> {
  const definitionIds: Partial<Record<Alias, string>> = {}
  const deploymentIds: string[] = []
  for (const deployment of plan.deployments) {
    const diagram = plan.diagrams[deployment.process]
    if (diagram === undefined) {
      throw new Error(`the tenant world has no diagram of ${deployment.process}`)
    }
    const { definitionId, deploymentId } = await deployed(engine, deployment, diagram)
    if (deploymentId === undefined) {
      throw new Error(`deploying ${deployment.alias} named no deployment`)
    }
    definitionIds[deployment.alias] = definitionId
    deploymentIds.push(deploymentId)
  }
  return { definitionIds: definitionIds as Record<Alias, string>, deploymentIds }
}

/** Starts `instance` on its version in `definitionIds`; fails where it waits at no open task. */
async function startWaiting<Alias extends string>(
  engine: C7SeedEngine,
  instance: C7WorldInstance<string, Alias>,
  definitionIds: Readonly<Record<Alias, string>>,
): Promise<string> {
  const id = await start(engine, instance, definitionIds[instance.deployment])
  const tasks = await engineCall<readonly unknown[]>(
    engine,
    `/task?processInstanceId=${encodeURIComponent(id)}`,
  )
  if (tasks.length === 0) {
    throw new Error(`${instance.businessKey} waits at no task`)
  }
  return id
}

/**
 * Deploys the tenant world's diagrams one by one, each into its tenant, then starts its failing
 * instances one by one and waits until each holds an open root incident, then starts those that
 * wait at a user task, each holding its task.
 */
export async function seedC7TenantWorld<
  Alias extends string,
  Instance extends string = never,
  Waiting extends string = never,
>(
  engine: C7SeedEngine,
  plan: C7TenantWorldPlan<Alias, Instance, Waiting>,
): Promise<C7SeededTenantWorld<Alias, Instance | Waiting>> {
  const { definitionIds, deploymentIds } = await deployAll(engine, plan)
  const instanceIds: Partial<Record<Instance | Waiting, string>> = {}
  const failing: string[] = []
  for (const instance of plan.instances ?? []) {
    const id = await start(engine, instance, definitionIds[instance.deployment])
    instanceIds[instance.businessKey] = id
    failing.push(id)
  }
  await waitForRootIncidentsOf(engine, failing)
  for (const instance of plan.waiting ?? []) {
    instanceIds[instance.businessKey] = await startWaiting(engine, instance, definitionIds)
  }
  return {
    definitionIds,
    deploymentIds,
    instanceIds: instanceIds as Record<Instance | Waiting, string>,
  }
}

/** Deletes `deploymentIds` with everything that runs on them. */
export async function removeC7Deployments(
  engine: C7SeedEngine,
  deploymentIds: readonly string[],
): Promise<void> {
  for (const id of deploymentIds) {
    await undeploy(engine, id)
  }
}
