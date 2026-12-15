import { C8VariableSeed } from "@miragon/pulse-c8-core/testing"
import { InstanceId, type ProcessRuntime, type VariableChanges } from "@miragon/pulse-engine-core"
import {
  WORLD_VARIABLE_INSTANCES,
  type CommandHarness,
  type SeededWorld,
  type VariableChangeWorld,
} from "@miragon/pulse-engine-core/testing"
import { expect, test } from "vitest"
import type { C8Adapter } from "../../src/index.js"
import { type RunningCluster, SECURITY } from "./engine-container.js"
import { ClusterCalls } from "./seed-world.js"

export type VariableHarness = CommandHarness<VariableChanges, VariableChangeWorld>

interface Prepared {
  readonly cluster: RunningCluster
  readonly runtime: ProcessRuntime
  readonly world: SeededWorld
}

const EXPORTED_WITHIN_MS = 60_000

function changesOf(
  adapter: C8Adapter,
  cluster: RunningCluster,
  login = cluster.writer,
): VariableChanges {
  const commands = adapter.commands({ endpoint: cluster.url, credentials: login, readOnly: false })
  if (commands === undefined || !("setVariable" in commands)) {
    throw new Error("the C8 adapter answers no variable change on a connection that writes")
  }
  return {
    setVariable: (instanceId, change) =>
      commands.setVariable?.(instanceId, change) ?? Promise.reject(new Error("no variable change")),
  }
}

export async function variableHarnessOf(
  adapter: C8Adapter,
  { cluster, runtime, world }: Prepared,
  login = cluster.writer,
): Promise<VariableHarness> {
  const seeded = await C8VariableSeed.seed(new ClusterCalls(cluster.url, cluster.seed), {
    definitionId: world.definitionIds["order@2"],
    instances: WORLD_VARIABLE_INSTANCES,
  })
  return {
    runtime,
    commands: changesOf(adapter, cluster, login),
    world: {
      instanceIds: {
        "CMD-EDIT": InstanceId(seeded.instanceIds["CMD-EDIT"]),
        "CMD-ENDED": InstanceId(seeded.instanceIds["CMD-ENDED"]),
      },
      unknown: { instanceId: world.unknown.instanceId },
    },
    writeVisibility: {
      withinMs: EXPORTED_WITHIN_MS,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
  }
}

export function registerReaderVariableChange(
  adapter: C8Adapter,
  clusterOf: () => RunningCluster,
  prepared: () => Promise<VariableHarness>,
): void {
  test.skipIf(SECURITY === "none")(
    "a login that only reads is refused a variable change as forbidden, naming UPDATE_PROCESS_INSTANCE",
    async () => {
      const { world } = await prepared()

      const refused = changesOf(adapter, clusterOf(), clusterOf().reader).setVariable(
        world.instanceIds["CMD-EDIT"],
        { name: "refused", valueJson: "1" },
      )

      await expect(refused).rejects.toMatchObject({
        failure: "forbidden",
        mayHaveApplied: false,
        hint: expect.stringContaining("UPDATE_PROCESS_INSTANCE") as unknown,
      })
    },
  )
}
