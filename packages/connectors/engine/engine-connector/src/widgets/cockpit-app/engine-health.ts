import type { ToneVariant } from "@miragon/pulse-ui"
import { useToolQuery } from "@miragon/pulse-widget-shell/widgets"
import type { CockpitDashboardData, EngineHealthData } from "../../view-models.js"
import { ENGINE_COCKPIT_OVERVIEW_DATA, ENGINE_HEALTH_DATA } from "../../tool-names.js"
import { VERDICT_TONE } from "../lib/health-verdict.js"

/**
 * An engine's live health on the landing and the fleet view, read through the engine overview's
 * own two feeds on its query keys, so a drill-in lands on a warm cache: the counts from its
 * definitions feed, the dot from its health feed's verdict (c7-core's `engineVerdict` on the
 * deployment's thresholds), the one the overview's badge shows. Failed jobs stay counted and
 * named; the dot is the verdict's alone, and beside it the root incidents outside any process it
 * judged (`outside`), which no count of the definitions holds. `failure` is the counts' read's
 * failure: before the first answer from its FIRST failed attempt, as a board's strip says it at
 * once, while the query client's retries go on quietly and an answer they get replaces it; over
 * counts on screen only once every retry failed, so a refetch that a retry mends never flickers
 * the row.
 */
export function useEngineHealth(engineId: string) {
  const args = { engine: engineId }
  const query = useToolQuery<CockpitDashboardData>(
    ["engine:cockpit-overview", engineId],
    ENGINE_COCKPIT_OVERVIEW_DATA,
    args,
  )
  const health = useToolQuery<EngineHealthData>(
    ["engine:health", engineId],
    ENGINE_HEALTH_DATA,
    args,
  )
  const summary = query.data?.summary
  return {
    query,
    failure: query.error ?? (query.data ? null : query.failureReason),
    summary,
    ...countsOf(summary),
    status: health.data?.status,
    // What the verdict judged outside any process: none before it, nor from a server before them.
    outside: health.data?.summary.outsideAnyProcess,
    tone: dotTone(health.data),
  }
}

/**
 * The counts a row names: its open incidents and its jobs without retries, each a lower bound where
 * a Camunda 8 cluster's is one; none to name where they are unknown.
 */
function countsOf(summary: CockpitDashboardData["summary"] | undefined) {
  const failed = summary?.totalFailedJobs ?? 0
  return {
    incidents: summary?.totalIncidents ?? 0,
    incidentsAtLeast: summary?.totalIncidentsAtLeast === true,
    failed: summary?.totalFailedJobsAtLeast ? { atLeast: failed } : failed,
  }
}

/**
 * Neutral until the verdict is read (or when it cannot be), where none was decided (a cluster
 * that lists no process to the server), and while it is ok.
 */
function dotTone(health: EngineHealthData | undefined): ToneVariant {
  if (!health || health.status === null) return "neutral"
  return VERDICT_TONE[health.status]
}
