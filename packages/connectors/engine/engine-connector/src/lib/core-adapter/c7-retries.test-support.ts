/**
 * engine-core's retry laws over the MCP server's SDK wire (#842 S5): `engine_retry_incident`
 * (retry-tool.test-support.ts) on the Camunda 7 engine the connector's suite started
 * (c7-runtime.engine.test.ts), on the kit's command world c7-core seeds after every other check
 * (`seedC7CommandWorld`, as the C7 adapter's suite seeds it), so the tool keeps the meaning the C7
 * adapter's retry port proves there: the job's retries set to 1 close exactly that incident, and
 * an unknown or retried incident is rejected.
 */
import { type C7SeedEngine, seedC7CommandWorld } from "@miragon/pulse-c7-core/testing"
import { InstanceId, type IncidentRetries, type ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  type CommandHarness,
  type IncidentRetryWorld,
  type SeededWorld,
  WORLD_BULK_INSTANCES,
  WORLD_COMMAND_INSTANCES,
  WORLD_MIGRATION_INSTANCES,
  WORLD_SECOND_TOKEN,
} from "@miragon/pulse-engine-core/testing"
import { engineModule } from "../../module.js"
import { toolRetries } from "./retry-tool.test-support.js"

/** The engine the suite started: its REST root and its flavor. */
interface StartedEngine {
  readonly url: string
  readonly flavor: string
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The retry part of the kit's command world on `engine`, retried through the server's tool. */
export async function c7RetryHarnessOf(
  { url, flavor }: StartedEngine,
  { runtime, world }: { readonly runtime: ProcessRuntime; readonly world: SeededWorld },
): Promise<CommandHarness<IncidentRetries, IncidentRetryWorld>> {
  const seed: C7SeedEngine = { url, send: (target, request) => fetch(target, request), wait }
  const plan = {
    instances: WORLD_COMMAND_INSTANCES,
    secondToken: WORLD_SECOND_TOKEN,
    bulk: WORLD_BULK_INSTANCES,
    migration: WORLD_MIGRATION_INSTANCES,
  }
  const seeded = await seedC7CommandWorld(seed, plan, world)
  const config = engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({ profiles: { retries: { url, flavor } } }),
  })
  return {
    runtime,
    commands: toolRetries(config, "retries", false),
    world: {
      instanceIds: {
        "CMD-RETRY": InstanceId(seeded.instanceIds["CMD-RETRY"]),
        "CMD-TWICE": InstanceId(seeded.instanceIds["CMD-TWICE"]),
        "CMD-KEEP": InstanceId(seeded.instanceIds["CMD-KEEP"]),
      },
      unknown: { incidentId: world.unknown.incidentId },
    },
  }
}
