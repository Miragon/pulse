/**
 * The conformance kit's world seeded on a cluster of c8-cluster.test-support.ts by its seeding
 * login, with c8-core's `C8WorldSeed` and the Zeebe diagrams of c8-core's world/ in the repository,
 * for the recording scripts of c8-core's recorded engines (c8-status.record.test.ts,
 * c8-screen-engine.record.test.ts).
 */

import fs from "node:fs"
import { C8WorldSeed } from "@miragon/pulse-c8-core/testing"
import {
  WORLD_DEPLOYMENTS,
  WORLD_INSTANCES,
  WORLD_LOCAL_VARIABLE,
} from "@miragon/pulse-engine-core/testing"
import { type RunningC8Cluster, seedEngineOf } from "./c8-cluster.test-support.js"

/** A world diagram, read from c8-core's world/ in the repository. */
function worldDiagram(process: string): string {
  const file = new URL(`../../../../../c8/c8-core/world/${process}.bpmn`, import.meta.url)
  return fs.readFileSync(file, "utf8")
}

/** The kit's world seeded on `cluster`: the ids of its versions and instances on it. */
export function seedC8World(cluster: Pick<RunningC8Cluster, "url" | "seed">) {
  const diagrams = Object.fromEntries(
    WORLD_DEPLOYMENTS.map(({ process }) => [process, worldDiagram(process)]),
  )
  return C8WorldSeed.seed(seedEngineOf(cluster.url, cluster.seed), {
    deployments: WORLD_DEPLOYMENTS,
    instances: WORLD_INSTANCES,
    localVariable: WORLD_LOCAL_VARIABLE,
    diagrams,
  })
}
