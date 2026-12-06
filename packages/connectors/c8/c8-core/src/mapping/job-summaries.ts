import { type DefinitionRef, ElementId, InstanceId, IsoTimestamp } from "@miragon/pulse-engine-core"
import type { JobId, JobSummary } from "../model/jobs.js"
import { type JobRowView, Present } from "../rest/index.js"
import type { VersionAsked } from "./definition-lookup.js"

export class JobSummaries {
  static versionOf(view: JobRowView): VersionAsked | undefined {
    const { definitionKey, bpmnProcessId } = view
    return definitionKey === undefined || bpmnProcessId === undefined
      ? undefined
      : { key: definitionKey, bpmnProcessId }
  }

  static of(view: JobRowView, definition: DefinitionRef): JobSummary {
    return {
      id: view.key as JobId,
      instanceId: InstanceId(view.instanceKey),
      definition,
      retriesLeft: Math.max(view.retries, 0),
      ...JobSummaries.elementOf(view.elementId),
      ...Present.fields({
        message: view.message === "" ? undefined : view.message,
        createdAt: view.createdAt === undefined ? undefined : IsoTimestamp(view.createdAt),
      }),
    }
  }

  private static elementOf(elementId: string | undefined): Pick<JobSummary, "elementId"> {
    return elementId === undefined ? {} : { elementId: ElementId(elementId) }
  }
}
