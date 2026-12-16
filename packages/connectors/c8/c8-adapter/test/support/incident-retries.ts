import { C8RetrySeed } from "@miragon/pulse-c8-core/testing"
import { InstanceId, type IncidentRetries, type ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  WORLD_RETRY_INSTANCES,
  type CommandHarness,
  type IncidentRetryWorld,
  type SeededWorld,
} from "@miragon/pulse-engine-core/testing"
import { expect, test } from "vitest"
import type { C8Adapter } from "../../src/index.js"
import { type RunningCluster, SECURITY } from "./engine-container.js"
import { ClusterCalls } from "./seed-world.js"

export type RetryHarness = CommandHarness<IncidentRetries, IncidentRetryWorld>

interface Prepared {
  readonly cluster: RunningCluster
  readonly runtime: ProcessRuntime
  readonly world: SeededWorld
}

const EXPORTED_WITHIN_MS = 60_000
const GRANT =
  "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with."

function retriesOf(
  adapter: C8Adapter,
  cluster: RunningCluster,
  login = cluster.writer,
): IncidentRetries {
  const commands = adapter.commands({ endpoint: cluster.url, credentials: login, readOnly: false })
  if (commands === undefined || !("retryIncident" in commands)) {
    throw new Error("the C8 adapter answers no retry on a connection that writes")
  }
  return {
    retryIncident: (incidentId) =>
      commands.retryIncident?.(incidentId) ?? Promise.reject(new Error("no retry")),
  }
}

export async function retryHarnessOf(
  adapter: C8Adapter,
  { cluster, runtime, world }: Prepared,
  login = cluster.writer,
): Promise<RetryHarness> {
  const seeded = await C8RetrySeed.seed(new ClusterCalls(cluster.url, cluster.seed), {
    definitionId: world.definitionIds["order@2"],
    instances: WORLD_RETRY_INSTANCES,
  })
  return {
    runtime,
    commands: retriesOf(adapter, cluster, login),
    world: {
      instanceIds: {
        "CMD-RETRY": InstanceId(seeded.instanceIds["CMD-RETRY"]),
        "CMD-TWICE": InstanceId(seeded.instanceIds["CMD-TWICE"]),
        "CMD-KEEP": InstanceId(seeded.instanceIds["CMD-KEEP"]),
      },
      unknown: { incidentId: world.unknown.incidentId },
    },
    writeVisibility: {
      withinMs: EXPORTED_WITHIN_MS,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
  }
}

export function registerReaderRetry(
  adapter: C8Adapter,
  clusterOf: () => RunningCluster,
  prepared: () => Promise<RetryHarness>,
): void {
  test.skipIf(SECURITY === "none")(
    "a login that only reads is refused the retry as forbidden, naming UPDATE_PROCESS_INSTANCE, and the incident stays open",
    async () => {
      const cluster = clusterOf()
      const { runtime, world } = await prepared()
      const instanceId = world.instanceIds["CMD-KEEP"]
      const open = async () => (await runtime.searchIncidents({ instanceId }, { limit: 5 })).items
      const [incident] = await open()
      if (incident === undefined) {
        throw new Error("CMD-KEEP has no open incident")
      }

      const refused = retriesOf(adapter, cluster, cluster.reader).retryIncident(incident.id)

      await expect(refused).rejects.toMatchObject({
        failure: "forbidden",
        mayHaveApplied: false,
        hint: GRANT,
      })
      expect((await open()).map(({ id }) => id)).toEqual([incident.id])
    },
  )
}
