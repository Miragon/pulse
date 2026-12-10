import type { VariableChange } from "@miragon/pulse-engine-core"
import { InstanceSummaries } from "../mapping/instance-summaries.js"
import type { InstanceView } from "../rest/index.js"
import { C8WriteError } from "./c8-write-error.js"

const ENDED: ReadonlySet<string> = new Set(["completed", "terminated"])
const SEARCH_LAGS =
  "The cluster's search shows a change a few seconds late, so refresh to see the instance's state."

export class ChangedVariables {
  static checked(change: VariableChange): string {
    if (change.name.trim() === "") {
      throw ChangedVariables.rejected("A variable needs a name, so Pulse changed nothing.")
    }
    if (change.type !== undefined) {
      throw ChangedVariables.rejected(
        `A cluster keeps no type of variable ${change.name}, only its JSON value, so Pulse changed nothing.`,
        "Send the value alone, without a type.",
      )
    }
    const text = change.valueJson.trim()
    try {
      JSON.parse(text)
    } catch {
      throw ChangedVariables.rejected(
        `The new value of ${change.name} is not valid JSON, so Pulse changed nothing.`,
      )
    }
    return text
  }

  static bodyOf(name: string, valueText: string, operationReference: number): string {
    const variables = `{${JSON.stringify(name)}:${valueText}}`
    return `{"variables":${variables},"local":true,"operationReference":${String(operationReference)}}`
  }

  static ensureRunning(instanceId: string, view: InstanceView | undefined): void {
    if (view === undefined || ENDED.has(InstanceSummaries.stateOf(view))) {
      throw ChangedVariables.rejected(
        `Instance ${instanceId} is not running on this cluster, so Pulse changed nothing.`,
      )
    }
  }

  static ended(instanceId: string, failed: C8WriteError): C8WriteError {
    return new C8WriteError(
      "rejected",
      `Instance ${instanceId} ended before the change reached it, though the cluster's search still showed it running. Pulse changed nothing.`,
      { mayHaveApplied: false, hint: SEARCH_LAGS, cause: failed },
    )
  }

  private static rejected(message: string, hint?: string): C8WriteError {
    return new C8WriteError("rejected", message, {
      mayHaveApplied: false,
      ...(hint === undefined ? {} : { hint }),
    })
  }
}
