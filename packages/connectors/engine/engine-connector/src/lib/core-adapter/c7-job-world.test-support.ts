/**
 * The kit's job world on the MCP server's Camunda 7 suite (c7-runtime.engine.test.ts): a version
 * of `pulse-invoice` from c7-core's world/ in the repository, whose one job fails once and waits an
 * hour with retries left, completes, or runs out of retries in an instance that is then canceled,
 * seeded by c7-core's `seedC7JobWorld` after the read laws ran, its ids branded for the kit's job
 * laws.
 */

import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { type C7SeedEngine, seedC7JobWorld } from "@miragon/pulse-c7-core/testing"
import { DefinitionId, InstanceId } from "@miragon/pulse-engine-core"
import {
  type JobInstanceAlias,
  type SeededJobWorld,
  WORLD_JOB,
  WORLD_JOB_INSTANCES,
} from "@miragon/pulse-engine-core/testing"

/** The job world, seeded by c7-core into the engine at `url` over the global fetch. */
export async function seedC7JobWorldAt(url: string): Promise<SeededJobWorld> {
  const engine: C7SeedEngine = {
    url,
    send: (target, request) => fetch(target, request),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }
  const diagram = new URL("../../../../../c7/c7-core/world/invoice.bpmn", import.meta.url)
  const world = await seedC7JobWorld(engine, {
    deployment: { alias: "invoice@1", process: "invoice" },
    diagram: readFileSync(fileURLToPath(diagram), "utf8"),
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
