import type { JobPanelData } from "../../view-models.js"
import type { HandOff, ViewContext } from "../lib/hand-off.js"

/** A fact that a count is a lower bound (a Camunda 8 cluster stopped counting); none where exact. */
const atLeastFact = (atLeast: true | undefined) => (atLeast === true ? true : undefined)

// The feed counts every job of the process scope and its jobs without retries in either listed
// scope, so the total is stated in both, never "N jobs, all of them failed"; a count a Camunda 8
// cluster stopped at says so beside it.
function jobPanelScope(data: JobPanelData) {
  return {
    processDefinitionKey: data.filters.processDefinitionKey,
    failedOnly: data.filters.failedOnly === true || undefined,
    totalJobs: data.allCount,
    totalJobsAtLeast: atLeastFact(data.allCountAtLeast),
    failedJobsAtLeast: atLeastFact(data.failedCountAtLeast),
  }
}

export function describeJobPanel(
  data: JobPanelData,
  engineId: string | undefined,
  loaded: number,
): ViewContext {
  const scope = jobPanelScope(data)
  return {
    summary: "The operator is viewing the job management panel.",
    ids: { engine: engineId, processDefinitionKey: scope.processDefinitionKey },
    facts: {
      totalJobs: scope.totalJobs,
      totalJobsAtLeast: scope.totalJobsAtLeast,
      failedJobs: data.failedCount,
      failedJobsAtLeast: scope.failedJobsAtLeast,
      loaded,
      failedOnly: scope.failedOnly,
    },
  }
}

// Which retry the toolset offers (batch, per job or none) is the module instructions' playbook.
export function triageJobsHandOff(data: JobPanelData, engineId: string | undefined): HandOff {
  const scope = jobPanelScope(data)
  return {
    intent: "askAi.jobs.triage",
    ids: {
      engine: engineId,
      processDefinitionKey: scope.processDefinitionKey,
    },
    facts: { totalJobs: scope.totalJobs, failedJobs: data.failedCount },
  }
}
