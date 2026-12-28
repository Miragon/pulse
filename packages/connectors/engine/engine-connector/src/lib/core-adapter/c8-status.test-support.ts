/**
 * What the server's status surfaces give of a Camunda 8 cluster (#767, slice B6), each read through
 * the module's own tool as a client calls it, by the default thresholds or critical from
 * `criticalIncidents` open root incidents: `engine_status` of the whole cluster and of the named
 * processes, the web app's verdict feed and the chat overview's health (#767 C2); and, read at the
 * same instant, each world process's numbers (`engine_process_stats`, #767 B4) beside the web app's
 * process screen of it, and the reads of the cockpit's routes beside the model's and the web app's
 * of the same numbers (c8-cockpit-reads.test-support.ts). The recording script of c8-core's
 * recorded status engine writes what they give and keeps every answer the reads need
 * (c8-status.record.test.ts), the numbers tests hold each to the recording over its answers
 * (engine-status-c8.numbers.test.ts, verdict-data-c8.numbers.test.ts,
 * process-stats.numbers.test.ts, the routes' in data/contract) and the Camunda 8 engine suite a
 * cluster seeded with the kit's world to its figures (`statusFigures`, c8-runtime.engine.test.ts).
 */

import type { z } from "zod"
import type { C8EdgeVerdict, C8ExpectedStatus } from "@miragon/pulse-c8-core/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "../../module.js"
import {
  ENGINE_HEALTH_DATA,
  ENGINE_PROCESS_STATS,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import { readCockpitRoutes } from "./c8-cockpit-reads.test-support.js"

/** The server over the cluster `engine` at `url` (its REST root, `…/v2`), without a login. */
export function c8StatusServer(engine: string, url: string, criticalIncidents?: number) {
  const config = engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({ profiles: { [engine]: { url, flavor: "camunda8" } } }),
    ...(criticalIncidents === undefined
      ? {}
      : { ENGINE_HEALTH_CRITICAL_INCIDENTS: String(criticalIncidents) }),
  })
  const recording = recordingModuleServer()
  engineModule.createPlugin(config).register(recording.server)
  const read = async (name: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    const tool = recording.tool(name)
    const result = await tool.call(
      (tool.config.inputSchema as z.ZodObject).parse({ engine, ...args }),
    )
    if ((result as { isError?: boolean }).isError === true) {
      throw new Error(`${name} on ${engine}: ${JSON.stringify(result)}`)
    }
    return feedPayload(result)
  }
  return {
    /** A tool or feed of the server, its decoded result for `args`. */
    read: <Data>(name: string, args: Record<string, unknown>) => read(name, args) as Promise<Data>,
    status: (processDefinitionKeyIn?: readonly string[]) =>
      read(ENGINE_STATUS, processDefinitionKeyIn === undefined ? {} : { processDefinitionKeyIn }),
    verdict: () => read(ENGINE_SCREEN_VERDICT_DATA),
    /** The chat overview's health (#767, C2). */
    health: () => read(ENGINE_HEALTH_DATA),
    /** A process's numbers over the last 14 days, by day in UTC (#767, B4). */
    stats: (processDefinitionKey: string) =>
      read(ENGINE_PROCESS_STATS, { processDefinitionKey, bucket: "day" }),
    /** The web app's process screen of a process at its latest version, but for how long it read. */
    screen: async (process: string): Promise<unknown> => {
      const screen = await read(ENGINE_SCREEN_PROCESS_DATA, { process })
      return { ...(screen as object), versionsAnsweredAt: undefined }
    },
  }
}

/** The processes whose numbers and process screens the recording holds: the kit world's two. */
export const NUMBERED_PROCESSES: readonly string[] = ["pulse-order", "pulse-dispatch"]

/** Each of `NUMBERED_PROCESSES` by its key, `read` of it. */
async function byProcess(read: (key: string) => Promise<unknown>) {
  const entries = await Promise.all(NUMBERED_PROCESSES.map(async (key) => [key, await read(key)]))
  return Object.fromEntries(entries) as Record<string, unknown>
}

/** A surface's `status`, the verdict it states. */
export const statusOf = (given: unknown): string | null =>
  (given as { readonly status: string | null }).status

/**
 * What the server's surfaces give of the cluster `engine` at `url`: by the default thresholds, the
 * whole cluster's status, the status of the processes `byKey` names, the verdict feed's and the
 * overview's health, read at once; then, each on a server of its own, what the status, the verdict
 * and the health judge critical from the open root incidents the status counts, and from one more;
 * last the reads of the cockpit's routes, whose answers the routes' numbers tests replay.
 */
export async function readC8Status(
  engine: string,
  url: string,
  byKey: readonly string[],
): Promise<Omit<C8ExpectedStatus, "cliStatus" | "cliStatusByKey">> {
  const server = c8StatusServer(engine, url)
  const [engineStatus, engineStatusByKey, verdict, health, processStats, processScreens] =
    await Promise.all([
      server.status(),
      server.status(byKey),
      server.verdict(),
      server.health(),
      byProcess(server.stats),
      byProcess(server.screen),
    ])
  const roots = (engineStatus as { rootIncidentsTotal: number }).rootIncidentsTotal
  const atEdges: C8EdgeVerdict[] = []
  for (const criticalIncidents of [roots, roots + 1]) {
    const edge = c8StatusServer(engine, url, criticalIncidents)
    const [status, judged, healthAt] = await Promise.all([
      edge.status(),
      edge.verdict(),
      edge.health(),
    ])
    atEdges.push({
      criticalIncidents,
      verdict: judged,
      engineStatus: statusOf(status) ?? "",
      health: statusOf(healthAt) ?? "",
    })
  }
  await readCockpitRoutes(server.read)
  return { engineStatus, engineStatusByKey, verdict, health, atEdges, processStats, processScreens }
}

/** A status group's figures: where it lies, its cause's type and how many incidents it holds. */
interface GroupFigures {
  readonly processDefinitionKey: string
  readonly activityId: string
  readonly type: string
  readonly count: number
}

/**
 * The figures of a cluster's `engine_status`, which a cluster seeded with the kit's world gives on
 * every run, whatever its keys and times: its verdict, its open root incidents and its groups.
 */
export function statusFigures(given: unknown) {
  const { status, rootIncidentsTotal, incidents } = given as {
    readonly status: string | null
    readonly rootIncidentsTotal: number
    readonly incidents: readonly GroupFigures[]
  }
  const groups = incidents.map(({ processDefinitionKey, activityId, type, count }) => ({
    processDefinitionKey,
    activityId,
    type,
    count,
  }))
  return { status, rootIncidentsTotal, groups }
}
