/**
 * The floor under the definition statistics (F123, owner decision 2026-11-26): ONE read of the
 * whole engine's `/process-definition/statistics` with the failed jobs and the root incidents
 * (c7-core's `readDefinitionStatistics`) per configured engine and CALLER in STATISTICS_FLOOR_MS
 * (30 s). The chat's overview and health, a process's numbers and incidents, the incidents
 * dashboard, an activity's incidents and the key of a bare definition id read the engine-wide
 * statistics, each folding these rows per call (`foldStatsByKey` over c7-core's fold), so a
 * Refresh within the floor, or a view that reads them beside another, sends no second read. A write
 * to the engine drops every caller's (`floor`), so the views a write invalidates count anew. Each
 * read holds a row per deployed version, and an engine keeps one read of each of 32 callers at most.
 * `readAt` is when the read was sent, which a view's bar names, so its freshness stays honest while
 * the rows answer again.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { type DefinitionStatisticsRow, readDefinitionStatistics } from "@miragon/pulse-c7-core"
import { enginePortFor } from "../lib/core-adapter/engine-port.js"
import { type Camunda7, floor, type FloorReading } from "../lib/engine/floor.js"
import { SCREEN_FLOOR_MS } from "./screens/screen-floor.js"

/** How long one statistics read answers again for the same engine and caller. */
export const STATISTICS_FLOOR_MS = SCREEN_FLOOR_MS

/** The engine's definition statistics as one read answered them. */
export interface StatisticsRead {
  /** Every deployed version with its instances, failed jobs and open root incidents per type. */
  readonly rows: readonly DefinitionStatisticsRow[]
  /** When the read was sent (epoch milliseconds). */
  readonly readAt: number
}

const statisticsFloor = floor(
  async ({ engine: { client }, sentAt }: FloorReading<Camunda7>): Promise<StatisticsRead> => ({
    rows: await readDefinitionStatistics(enginePortFor(client), { failedJobs: true }),
    readAt: sentAt.getTime(),
  }),
)

/** The engine's definition statistics for this caller: a read of the last 30 s, else one sent now. */
export const readStatistics = (client: Client): Promise<StatisticsRead> =>
  statisticsFloor({ client })

/**
 * This caller's statistics read of the last 30 s when one answered and stays, without reading or
 * waiting (`Floor.peek`): none while the floor is cold, or its read still out or failed.
 */
export const peekStatistics = (client: Client): StatisticsRead | undefined =>
  statisticsFloor.peek({ client })
