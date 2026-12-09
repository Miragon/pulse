import { Incidents } from "../mapping/incidents.js"
import type { IncidentView } from "../rest/index.js"
import { C8WriteError } from "./c8-write-error.js"

const OUT_OF_RETRIES: ReadonlySet<string> = new Set([
  "JOB_NO_RETRIES",
  "EXECUTION_LISTENER_NO_RETRIES",
  "TASK_LISTENER_NO_RETRIES",
  "AD_HOC_SUB_PROCESS_NO_RETRIES",
])

const RESOLVE_ELSEWHERE = "Fix its cause, then resolve it in Operate."
const RETRY_AGAIN = "Retry the incident again, or resolve it in Operate."
const SEARCH_LAGS =
  "The cluster's search shows a change a few seconds late, so refresh to see the incident's state."

export class RetriedIncidents {
  static jobOf(incidentId: string, view: IncidentView | undefined): string {
    if (view === undefined || !Incidents.isOpen(view)) {
      throw RetriedIncidents.rejected(
        `Incident ${incidentId} is not open on this cluster, so Pulse retried nothing.`,
      )
    }
    if (!OUT_OF_RETRIES.has(view.type) || view.jobKey === undefined) {
      throw RetriedIncidents.rejected(
        `Incident ${incidentId} (${view.type}) names no job without retries, so Pulse retried nothing.`,
        { hint: RESOLVE_ELSEWHERE },
      )
    }
    return view.jobKey
  }

  static unresolved(incidentId: string, failed: C8WriteError, gone: boolean): C8WriteError {
    if (gone) {
      return new C8WriteError(
        "rejected",
        `Incident ${incidentId} was resolved already, though the cluster's search still showed it open. Pulse set the retries of its job to 1 and resolved nothing.`,
        { mayHaveApplied: true, hint: SEARCH_LAGS, cause: failed },
      )
    }
    return new C8WriteError(
      failed.failure,
      `Pulse set the retries of the job of incident ${incidentId} to 1, but the cluster did not confirm the incident resolved: ${failed.message}`,
      { mayHaveApplied: true, hint: failed.hint ?? RETRY_AGAIN, cause: failed },
    )
  }

  private static rejected(message: string, words: { readonly hint?: string } = {}): C8WriteError {
    return new C8WriteError("rejected", message, { mayHaveApplied: false, ...words })
  }
}
