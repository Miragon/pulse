import type { EngineDialect, JobPanelData } from "../../view-models.js"
import { type HandOff, useHandOffsShown, type ViewContext } from "../lib/hand-off.js"

/** A fact that a count is a lower bound (a Camunda 8 cluster stopped counting); none where exact. */
const atLeastFact = (atLeast: true | undefined) => (atLeast === true ? true : undefined)

// The feed counts every job of the process scope and its jobs without retries in either listed
// scope, so the total is stated in both, never "N jobs, all of them failed"; a count a Camunda 8
// cluster stopped at says so beside it, in the model context and the triage alike.
function countFacts(data: JobPanelData) {
  return {
    totalJobs: data.allCount,
    totalJobsAtLeast: atLeastFact(data.allCountAtLeast),
    failedJobs: data.failedCount,
    failedJobsAtLeast: atLeastFact(data.failedCountAtLeast),
  }
}

/** The ids of both: the engine and the process the panel is scoped to. */
const idsOf = (data: JobPanelData, engineId: string | undefined) => ({
  engine: engineId,
  processDefinitionKey: data.filters.processDefinitionKey,
})

export function describeJobPanel(
  data: JobPanelData,
  engineId: string | undefined,
  loaded: number,
): ViewContext {
  return {
    summary: "The operator is viewing the job management panel.",
    ids: idsOf(data, engineId),
    facts: {
      ...countFacts(data),
      loaded,
      failedOnly: data.filters.failedOnly === true || undefined,
    },
  }
}

/**
 * Which hand-offs the jobs offer where the host shows hand-offs: the triage on every dialect, since
 * the model lists every dialect's jobs (`engine_get_screen`'s jobs, #841 M6, which decision 4
 * waited for); a row's ticket draft on every dialect too, since the model drafts a cluster's
 * incident by its key (#841 M4) and a cluster's job without retries holds one (#941); a row's
 * explanation on Camunda 7 alone, since a job's stack trace stays a Camunda 7 read (#841).
 */
export function useJobHandOffs(dialect: EngineDialect | undefined) {
  const shown = useHandOffsShown()
  return { triage: shown, rows: shown, explain: shown && dialect !== "c8" }
}

// Which retry the toolset offers (batch, per job or none) is the module instructions' playbook.
export function triageJobsHandOff(data: JobPanelData, engineId: string | undefined): HandOff {
  return { intent: "askAi.jobs.triage", ids: idsOf(data, engineId), facts: countFacts(data) }
}
