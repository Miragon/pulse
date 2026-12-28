/**
 * The floor under the chat's engine health (F123, owner decision 2026-11-26): the health feed, the
 * overview's verdict and the fleet's dots read it, and its build sends the incident scan and the
 * day's history counts beside the engine-wide statistics (`readStatistics`, on a floor of their
 * own), all at once. A health is as old as its statistics, which its bar names (`fetchedAt`), so a
 * Refresh within their 30 s reads nothing again and the first one after it builds anew with a new
 * read.
 */

import type { Client } from "@miragon/pulse-c7-client"
import type { VerdictThresholds } from "@miragon/pulse-c7-core"
import { type Camunda7, floor, type Reading } from "../lib/engine/floor.js"
import type { EngineHealthData } from "../view-models.js"
import { buildEngineHealthData } from "./health-data.js"

/** A caller's health of an engine, one per thresholds. */
const healthFloor = floor(
  (
    { engine: { client, engineId } }: Reading<Camunda7 & { readonly engineId: string }>,
    thresholds: VerdictThresholds,
  ): Promise<EngineHealthData> => buildEngineHealthData(client, engineId, thresholds),
  { holds: { answers: 2 } },
)

/** The health of `engineId` for this caller, built on the statistics read it answers from. */
export const cachedEngineHealthData = (
  client: Client,
  engineId: string,
  thresholds: VerdictThresholds,
): Promise<EngineHealthData> => healthFloor({ client, engineId }, thresholds)
