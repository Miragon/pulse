import { ElementId, IncidentId, IsoTimestamp, type InstanceId } from "../../model/ids.js"
import type { DefinitionRef } from "../../model/read-models.js"
import type { FakeIncident } from "./fake-engine-state.js"

const FAILED_AT = IsoTimestamp("2026-10-21T08:00:02Z")
const STACKTRACE = [
  "org.example.TaskFailure: Cannot resolve identifier",
  "\tat org.example.Worker.execute(Worker.java:42)",
  "Caused by: org.example.MissingBean: Cannot resolve identifier",
].join("\n")
const ROOT_CAUSE = "MissingBean: Cannot resolve identifier"
const ROOT_CAUSE_LINE = 2

export class FakeFailures {
  static of(instanceId: InstanceId, definition: DefinitionRef, elementId: string): FakeIncident {
    return {
      incident: {
        id: IncidentId(`incident-of-${instanceId}`),
        instanceId,
        definition,
        elementId: ElementId(elementId),
        type: "failedTask",
        message: "Cannot resolve identifier",
        createdAt: FAILED_AT,
        retriesLeft: 0,
        job: { id: `job-of-${instanceId}` },
      },
      fullDetails: {
        kind: "stacktrace",
        text: STACKTRACE,
        truncated: false,
        rootCause: ROOT_CAUSE,
        rootCauseLine: ROOT_CAUSE_LINE,
      },
    }
  }
}
