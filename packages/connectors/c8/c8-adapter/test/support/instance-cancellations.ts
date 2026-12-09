import { C8CancelSeed } from "@miragon/pulse-c8-core/testing"
import {
  InstanceId,
  type InstanceCancellations,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import {
  WORLD_CANCEL_INSTANCES,
  type CommandHarness,
  type InstanceCancelWorld,
  type SeededWorld,
} from "@miragon/pulse-engine-core/testing"
import { expect, test } from "vitest"
import type { C8Adapter } from "../../src/index.js"
import { type RunningCluster, SECURITY } from "./engine-container.js"
import { ClusterCalls } from "./seed-world.js"

export type CancelHarness = CommandHarness<InstanceCancellations, InstanceCancelWorld>

interface Prepared {
  readonly cluster: RunningCluster
  readonly runtime: ProcessRuntime
  readonly world: SeededWorld
}

const EXPORTED_WITHIN_MS = 60_000

function cancelsOf(
  adapter: C8Adapter,
  cluster: RunningCluster,
  login = cluster.writer,
): InstanceCancellations {
  const commands = adapter.commands({ endpoint: cluster.url, credentials: login, readOnly: false })
  if (commands === undefined || !("cancelInstance" in commands)) {
    throw new Error("the C8 adapter answers no cancel on a connection that writes")
  }
  return {
    cancelInstance: (instanceId, reason) =>
      commands.cancelInstance?.(instanceId, reason) ?? Promise.reject(new Error("no cancel")),
  }
}

export async function cancelHarnessOf(
  adapter: C8Adapter,
  { cluster, runtime, world }: Prepared,
): Promise<CancelHarness> {
  const seeded = await C8CancelSeed.seed(new ClusterCalls(cluster.url, cluster.seed), {
    definitionIds: world.definitionIds,
    instances: WORLD_CANCEL_INSTANCES,
  })
  return {
    runtime,
    commands: cancelsOf(adapter, cluster),
    world: {
      instanceIds: {
        "CMD-CANCEL": InstanceId(seeded.instanceIds["CMD-CANCEL"]),
        "CMD-CALLER": InstanceId(seeded.instanceIds["CMD-CALLER"]),
        "CMD-DONE": InstanceId(seeded.instanceIds["CMD-DONE"]),
        "CMD-CHAIN": InstanceId(seeded.instanceIds["CMD-CHAIN"]),
      },
      unknown: { instanceId: world.unknown.instanceId },
    },
    writeVisibility: {
      withinMs: EXPORTED_WITHIN_MS,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
  }
}

export function registerReaderCancel(
  adapter: C8Adapter,
  clusterOf: () => RunningCluster,
  prepared: () => Promise<CancelHarness>,
): void {
  test.skipIf(SECURITY === "none")(
    "a login that only reads is refused a cancel as forbidden, naming CANCEL_PROCESS_INSTANCE",
    async () => {
      const { world } = await prepared()

      const refused = cancelsOf(adapter, clusterOf(), clusterOf().reader).cancelInstance(
        world.instanceIds["CMD-CALLER"],
        "A reader may not cancel.",
      )

      await expect(refused).rejects.toMatchObject({
        failure: "forbidden",
        mayHaveApplied: false,
        hint: expect.stringContaining("CANCEL_PROCESS_INSTANCE") as unknown,
      })
    },
  )
}
