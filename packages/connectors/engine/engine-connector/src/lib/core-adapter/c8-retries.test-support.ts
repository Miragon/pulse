/**
 * engine-core's write laws over the MCP server's own Camunda 8 wire: the commands are its contract
 * tools (retry-tool.test-support.ts), `engine_retry_incident` (#842 S5) and
 * `engine_change_variable` (#842 S9), on a server with OAuth, over a profile that says
 * `"readOnly": false` and signs in as the cluster's writer (`UPDATE_PROCESS_INSTANCE` beside the
 * reads, as the C8 adapter's suite grants it, and `CANCEL_PROCESS_INSTANCE` for
 * `engine_cancel_process_instance`, #842 S8). The worlds are the kit's retry and variable parts and
 * its cancel world, which c8-core seeds after every other check (`C8RetrySeed`, `C8VariableSeed`,
 * `C8CancelSeed`), read by the read
 * laws' runtime once the cluster exported the change (`writeVisibility`). A login that only reads
 * is refused the retry.
 */
import { expect } from "vitest"
import { C8CancelSeed, C8RetrySeed, C8VariableSeed } from "@miragon/pulse-c8-core/testing"
import {
  InstanceId,
  type IncidentRetries,
  type InstanceCancellations,
  type ProcessRuntime,
  type VariableChanges,
} from "@miragon/pulse-engine-core"
import {
  type CommandHarness,
  type IncidentRetryWorld,
  type InstanceCancelWorld,
  type SeededWorld,
  type VariableChangeWorld,
  WORLD_CANCEL_INSTANCES,
  WORLD_RETRY_INSTANCES,
  WORLD_VARIABLE_INSTANCES,
} from "@miragon/pulse-engine-core/testing"
import { engineModule } from "../../module.js"
import { type RunningC8Cluster, seedEngineOf } from "./c8-cluster.test-support.js"
import { profileOf } from "./c8-profiles.test-support.js"
import { toolCancels, toolRetries, toolVariableChanges } from "./retry-tool.test-support.js"

export type RetryHarness = CommandHarness<IncidentRetries, IncidentRetryWorld>
export type VariableHarness = CommandHarness<VariableChanges, VariableChangeWorld>
export type CancelHarness = CommandHarness<InstanceCancellations, InstanceCancelWorld>

const EXPORTED_WITHIN_MS = 60_000
const WRITE_VISIBILITY = {
  withinMs: EXPORTED_WITHIN_MS,
  wait: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
}
const GRANT =
  "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with."

/** The configuration of `engine` over `cluster`, its profile writing and signing in as `login`. */
function writingConfig(cluster: RunningC8Cluster, engine: string, login = cluster.writer) {
  const { profile, secrets } = profileOf(cluster.url, login, "ENGINE_SECRET_C8_WRITER")
  return engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({ profiles: { [engine]: { ...profile, readOnly: false } } }),
    ...secrets,
  })
}

/** The retry of `engine` over `cluster`, signing in as `login`. */
function retriesAs(cluster: RunningC8Cluster, engine: string, login = cluster.writer) {
  return toolRetries(writingConfig(cluster, engine, login), engine, true)
}

/** The retry part of the kit's world on `cluster`, retried through the server's tool. */
export async function retryHarnessOf(
  cluster: RunningC8Cluster,
  engine: string,
  { runtime, world }: { readonly runtime: ProcessRuntime; readonly world: SeededWorld },
): Promise<RetryHarness> {
  const seeded = await C8RetrySeed.seed(seedEngineOf(cluster.url, cluster.seed), {
    definitionId: world.definitionIds["order@2"],
    instances: WORLD_RETRY_INSTANCES,
  })
  return {
    runtime,
    commands: retriesAs(cluster, engine),
    world: {
      instanceIds: {
        "CMD-RETRY": InstanceId(seeded.instanceIds["CMD-RETRY"]),
        "CMD-TWICE": InstanceId(seeded.instanceIds["CMD-TWICE"]),
        "CMD-KEEP": InstanceId(seeded.instanceIds["CMD-KEEP"]),
      },
      unknown: { incidentId: world.unknown.incidentId },
    },
    writeVisibility: WRITE_VISIBILITY,
  }
}

/** The variable part of the kit's world on `cluster`, changed through the server's tool. */
export async function variableHarnessOf(
  cluster: RunningC8Cluster,
  engine: string,
  { runtime, world }: { readonly runtime: ProcessRuntime; readonly world: SeededWorld },
): Promise<VariableHarness> {
  const seeded = await C8VariableSeed.seed(seedEngineOf(cluster.url, cluster.seed), {
    definitionId: world.definitionIds["order@2"],
    instances: WORLD_VARIABLE_INSTANCES,
  })
  return {
    runtime,
    commands: toolVariableChanges(writingConfig(cluster, engine), engine, true),
    world: {
      instanceIds: {
        "CMD-EDIT": InstanceId(seeded.instanceIds["CMD-EDIT"]),
        "CMD-ENDED": InstanceId(seeded.instanceIds["CMD-ENDED"]),
      },
      unknown: { instanceId: world.unknown.instanceId },
    },
    writeVisibility: WRITE_VISIBILITY,
  }
}

/** The cancel world on `cluster`, seeded after every other check, cancelled through the tool. */
export async function cancelHarnessOf(
  cluster: RunningC8Cluster,
  engine: string,
  { runtime, world }: { readonly runtime: ProcessRuntime; readonly world: SeededWorld },
): Promise<CancelHarness> {
  const { definitionIds, unknown } = world
  const seeded = await C8CancelSeed.seed(seedEngineOf(cluster.url, cluster.seed), {
    definitionIds,
    instances: WORLD_CANCEL_INSTANCES,
  })
  const id = (alias: keyof typeof seeded.instanceIds) => InstanceId(seeded.instanceIds[alias])
  return {
    runtime,
    commands: toolCancels(writingConfig(cluster, engine), engine, true),
    world: {
      instanceIds: {
        "CMD-CANCEL": id("CMD-CANCEL"),
        "CMD-CALLER": id("CMD-CALLER"),
        "CMD-DONE": id("CMD-DONE"),
        "CMD-CHAIN": id("CMD-CHAIN"),
      },
      unknown: { instanceId: unknown.instanceId },
    },
    writeVisibility: WRITE_VISIBILITY,
  }
}

/**
 * A retry as the login that only reads, its profile saying `"readOnly": false` all the same: the
 * cluster refuses it `forbidden`, the words naming the grant, and CMD-KEEP's incident stays open.
 */
export async function readerRefusedOn(
  cluster: RunningC8Cluster,
  engine: string,
  { runtime, world }: RetryHarness,
): Promise<void> {
  const instanceId = world.instanceIds["CMD-KEEP"]
  const open = async () =>
    (await runtime.searchIncidents({ instanceId }, { limit: 5 })).items.map(({ id }) => id)
  const [incident] = await open()
  if (incident === undefined) throw new Error("CMD-KEEP has no open incident")
  await expect(
    retriesAs(cluster, engine, cluster.reader).retryIncident(incident),
  ).rejects.toMatchObject({
    failure: "forbidden",
    message: expect.stringContaining(GRANT) as unknown,
  })
  expect(await open()).toEqual([incident])
}
