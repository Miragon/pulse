/**
 * engine-core's write laws over the MCP server's SDK wire, through its contract tools
 * (retry-tool.test-support.ts) on the Camunda 7 engine the connector's suite started
 * (c7-runtime.engine.test.ts), on the kit's command world c7-core seeds once after every other
 * check (`seedC7CommandWorld`, as the C7 adapter's suite seeds it), so each tool keeps the meaning
 * the C7 adapter's port proves there. `engine_retry_incident` (#842 S5): the job's retries set to
 * 1 close exactly that incident, and an unknown or retried incident is rejected.
 * `engine_change_variable` (#842 S9): a changed variable reads back with its value, kind and type,
 * and an unknown or ended instance's change is rejected; the law of a number past 2^53 waits for
 * the server's own read of such a Long, which gives its digits as text.
 * `engine_cancel_process_instance` (#842 S8): on the kit's cancel world, seeded apart after them
 * (`seedC7CancelWorld`), a root ends with what it called and a called instance is refused, naming
 * its root, as a cluster refuses one.
 */
import {
  type C7SeedEngine,
  seedC7CancelWorld,
  seedC7CommandWorld,
} from "@miragon/pulse-c7-core/testing"
import {
  InstanceId,
  type IncidentRetries,
  type InstanceCancellations,
  type ProcessRuntime,
  type VariableChanges,
} from "@miragon/pulse-engine-core"
import {
  type CommandHarness,
  ConformanceKit,
  type IncidentRetryWorld,
  type InstanceCancelWorld,
  type SeededWorld,
  VARIABLE_CHANGE_CASE,
  type VariableChangeWorld,
  WORLD_BULK_INSTANCES,
  WORLD_CANCEL_INSTANCES,
  WORLD_COMMAND_INSTANCES,
  WORLD_MIGRATION_INSTANCES,
  WORLD_SECOND_TOKEN,
} from "@miragon/pulse-engine-core/testing"
import { engineModule } from "../../module.js"
import { toolCancels, toolRetries, toolVariableChanges } from "./retry-tool.test-support.js"

/** The engine the suite started: its REST root and its flavor. */
interface StartedEngine {
  readonly url: string
  readonly flavor: string
}

/** What the suite hands the write laws: its runtime and its seeded world. */
interface Prepared {
  readonly runtime: ProcessRuntime
  readonly world: SeededWorld
}

type SeededCommands = Awaited<ReturnType<typeof seedC7CommandWorld>>

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * The variable laws the server's Camunda 7 read holds: every one but that of a number past 2^53,
 * which its wire reads back as its digits in a string (the follow-up of #842 S9).
 */
export const C7_TOOL_VARIABLE_LAWS = ConformanceKit.variableChangeLaws().filter(
  ({ name }) => name !== VARIABLE_CHANGE_CASE.variableLossless,
)

/** The engine's profile as the boot reads it, under the name `writes`. */
const configOf = ({ url, flavor }: StartedEngine) =>
  engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({ profiles: { writes: { url, flavor } } }),
  })

/**
 * The kit's command world on `engine`, seeded at its first call, after every other check, for the
 * retry and the variable laws both: each later call answers that one seeding.
 */
export function c7CommandWorldOf(
  engine: StartedEngine,
  world: SeededWorld,
): () => Promise<SeededCommands> {
  const seed: C7SeedEngine = {
    url: engine.url,
    send: (target, request) => fetch(target, request),
    wait,
  }
  const plan = {
    instances: WORLD_COMMAND_INSTANCES,
    secondToken: WORLD_SECOND_TOKEN,
    bulk: WORLD_BULK_INSTANCES,
    migration: WORLD_MIGRATION_INSTANCES,
  }
  let seeded: Promise<SeededCommands> | undefined
  return () => (seeded ??= seedC7CommandWorld(seed, plan, world))
}

/** The retry part of the kit's command world on `engine`, retried through the server's tool. */
export async function c7RetryHarnessOf(
  engine: StartedEngine,
  { runtime, world }: Prepared,
  seeded: () => Promise<SeededCommands>,
): Promise<CommandHarness<IncidentRetries, IncidentRetryWorld>> {
  const { instanceIds } = await seeded()
  return {
    runtime,
    commands: toolRetries(configOf(engine), "writes", false),
    world: {
      instanceIds: {
        "CMD-RETRY": InstanceId(instanceIds["CMD-RETRY"]),
        "CMD-TWICE": InstanceId(instanceIds["CMD-TWICE"]),
        "CMD-KEEP": InstanceId(instanceIds["CMD-KEEP"]),
      },
      unknown: { incidentId: world.unknown.incidentId },
    },
  }
}

/** The variable part of the kit's command world on `engine`, changed through the server's tool. */
export async function c7VariableHarnessOf(
  engine: StartedEngine,
  { runtime, world }: Prepared,
  seeded: () => Promise<SeededCommands>,
): Promise<CommandHarness<VariableChanges, VariableChangeWorld>> {
  const { instanceIds } = await seeded()
  return {
    runtime,
    commands: toolVariableChanges(configOf(engine), "writes", false),
    world: {
      instanceIds: {
        "CMD-EDIT": InstanceId(instanceIds["CMD-EDIT"]),
        "CMD-ENDED": InstanceId(instanceIds["CMD-ENDED"]),
      },
      unknown: { instanceId: world.unknown.instanceId },
    },
  }
}

/** The kit's cancel world on `engine`, seeded at the call, cancelled through the server's tool. */
export async function c7CancelHarnessOf(
  engine: StartedEngine,
  { runtime, world }: Prepared,
): Promise<CommandHarness<InstanceCancellations, InstanceCancelWorld>> {
  const seed: C7SeedEngine = {
    url: engine.url,
    send: (target, request) => fetch(target, request),
    wait,
  }
  const { instanceIds } = await seedC7CancelWorld(seed, WORLD_CANCEL_INSTANCES, world)
  return {
    runtime,
    commands: toolCancels(configOf(engine), "writes", false),
    world: {
      instanceIds: {
        "CMD-CANCEL": InstanceId(instanceIds["CMD-CANCEL"]),
        "CMD-CALLER": InstanceId(instanceIds["CMD-CALLER"]),
        "CMD-DONE": InstanceId(instanceIds["CMD-DONE"]),
        "CMD-CHAIN": InstanceId(instanceIds["CMD-CHAIN"]),
      },
      unknown: { instanceId: world.unknown.instanceId },
    },
  }
}
