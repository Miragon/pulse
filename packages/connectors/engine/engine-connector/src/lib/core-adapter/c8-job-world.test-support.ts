/**
 * The kit's job world on the MCP server's Camunda 8 suite (c8-runtime.engine.test.ts): a version
 * of `pulse-invoice` from c8-core's world/ in the repository, whose one job fails with retries left
 * and a back-off of an hour, completes, or fails without retries in an instance that is then
 * canceled, seeded by c8-core's `C8JobSeed` as the cluster's seeding login after the routes, its
 * ids branded for the kit's job laws.
 */

import fs from "node:fs"
import { C8JobSeed, type C8SeedEngine } from "@miragon/pulse-c8-core/testing"
import { DefinitionId, InstanceId } from "@miragon/pulse-engine-core"
import {
  type JobInstanceAlias,
  type SeededJobWorld,
  WORLD_JOB,
  WORLD_JOB_INSTANCES,
} from "@miragon/pulse-engine-core/testing"

/** The job world, seeded by c8-core into the cluster `engine` reaches. */
export async function seedC8JobWorldAt(engine: C8SeedEngine): Promise<SeededJobWorld> {
  const diagram = new URL("../../../../../c8/c8-core/world/invoice.bpmn", import.meta.url)
  const world = await C8JobSeed.seed(engine, {
    process: WORLD_JOB.process,
    diagram: fs.readFileSync(diagram, "utf8"),
    instances: WORLD_JOB_INSTANCES,
    retriesLeft: WORLD_JOB.retriesLeft,
  })
  const entries = Object.entries<string>(world.instanceIds).map(([alias, id]) => [
    alias,
    InstanceId(id),
  ])
  return {
    definitionId: DefinitionId(world.definitionId),
    instanceIds: Object.fromEntries(entries) as Record<JobInstanceAlias, InstanceId>,
  }
}
