/**
 * The reasons of @miragon/pulse-c7-core as tool errors: a code `withToolErrors` prints as
 * `[CODE] message`, and a message in the tools' parameter names. Names no tool.
 */

import { isWorkflowError, type Selection, type WorkflowErrorReason } from "@miragon/pulse-c7-core"

/** An error `withToolErrors` prints with its code. */
export class WorkflowToolError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "WorkflowToolError"
  }
}

/** What a NOT_FOUND adds on Camunda 7: where an ended instance cannot be found. */
const NO_HISTORY = "If the engine's history level is none, ended instances cannot be found."

/**
 * What a NOT_FOUND adds on a Camunda 8 cluster, whose searches and reads by key answer as exported:
 * an instance started a moment ago may not be there yet.
 */
export const AS_EXPORTED =
  "A cluster answers as exported: an instance started a moment ago may be found on a later call."

/** `businessKey "B-1"`, `processDefinitionKey "order"` or both. */
function filters(selection: Selection): string {
  return [
    selection.businessKey === undefined ? undefined : `businessKey "${selection.businessKey}"`,
    selection.processDefinitionKey === undefined
      ? undefined
      : `processDefinitionKey "${selection.processDefinitionKey}"`,
  ]
    .filter((part) => part !== undefined)
    .join(" and ")
}

/** The filter not given yet that would narrow the selection, if any. */
function narrowing(selection: Selection): string[] {
  if (selection.businessKey === undefined) return ["narrow with businessKey"]
  if (selection.processDefinitionKey === undefined) return ["narrow with processDefinitionKey"]
  return []
}

/** The reason of a selection more than one instance may answer. */
export type AmbiguousSelection = Extract<WorkflowErrorReason, { kind: "selection-ambiguous" }>

/**
 * What a refusal offers: an id, the filter not given yet, and `latest` only where it may settle the
 * selection, never to one that took it and never where `why` says the candidates' calls left it
 * unsettled. Camunda 7 raises the refusal without either, with two candidates or more.
 */
function advice({ selection, candidates }: AmbiguousSelection, why: string | undefined): string {
  const pass =
    candidates.length === 1
      ? "pass the candidate's id as processInstanceId"
      : "pass one as processInstanceId"
  const options = [pass, ...narrowing(selection)]
  if (selection.latest || why !== undefined) return options.join(" or ")
  return `${options.join(", ")}, or take the most recently started with latest: true`
}

/**
 * The refusal of a selection more than one candidate may answer, `why` saying what happened where
 * the count alone does not: a cluster's selection hands in how the instances its candidates called,
 * which carry their business key, left it unsettled.
 */
export function ambiguousSelection(reason: AmbiguousSelection, why?: string): WorkflowToolError {
  const { selection, candidates, more } = reason
  const both = selection.businessKey !== undefined && selection.processDefinitionKey !== undefined
  const count = more ? `more than ${String(candidates.length)}` : String(candidates.length)
  return new WorkflowToolError(
    "AMBIGUOUS_SELECTION",
    `${filters(selection)} ${both ? "match" : "matches"} ${count} process instances: ` +
      `${why === undefined ? "" : `${why}, so `}${advice(reason, why)}. Candidates, running ` +
      `before ended, the most recently started first (running ones without startTime last, in ` +
      `engine order): ${JSON.stringify(candidates)}`,
  )
}

/**
 * The tool error of the reasons the read composites raise; any other reason keeps its kind. A
 * NOT_FOUND and an UNEXPECTED_ANSWER name the engine asked (` (engine <id>)`), as the client's
 * engine errors do, a NOT_FOUND then where an ended instance may not be found (`ended`).
 */
function reasonError(
  reason: WorkflowErrorReason,
  engine: string,
  ended: string,
): WorkflowToolError {
  switch (reason.kind) {
    case "selection-conflict":
      return new WorkflowToolError(
        "INVALID_SELECTION",
        "processInstanceId excludes businessKey, processDefinitionKey and latest.",
      )
    case "selection-missing":
      return new WorkflowToolError(
        "INVALID_SELECTION",
        reason.latest
          ? "latest needs businessKey or processDefinitionKey."
          : "Select a process instance: processInstanceId, businessKey (optionally with " +
              "processDefinitionKey) or processDefinitionKey with latest: true.",
      )
    case "selection-not-found":
      return new WorkflowToolError(
        "NOT_FOUND",
        `No process instance with ${filters(reason.selection)}, running or in the history${engine}. ${ended}`,
      )
    case "selection-ambiguous":
      return ambiguousSelection(reason)
    case "latest-needs-history":
      return new WorkflowToolError(
        "INVALID_SELECTION",
        "latest needs the history (level activity or higher) to order instances; pass processInstanceId instead.",
      )
    case "instance-missing":
      return new WorkflowToolError(
        "NOT_FOUND",
        `Process instance ${reason.id} does not exist, neither running nor in the history${engine}. ${ended}`,
      )
    case "unexpected-answer":
      return new WorkflowToolError(
        "UNEXPECTED_ANSWER",
        `The engine answered ${reason.operationId} in a shape the REST API does not document${engine}: ${reason.problem}.`,
      )
    default:
      return new WorkflowToolError("WORKFLOW", reason.kind)
  }
}

/**
 * A WorkflowError as its tool error, a NOT_FOUND or an UNEXPECTED_ANSWER naming `engineId`, a
 * NOT_FOUND closing with `ended` (Camunda 7's history level by default, `AS_EXPORTED` on a
 * cluster); anything else unchanged (engine errors print as before).
 */
export function asToolError(error: unknown, engineId?: string, ended = NO_HISTORY): unknown {
  const engine = engineId === undefined ? "" : ` (engine ${engineId})`
  return isWorkflowError(error) ? reasonError(error.reason, engine, ended) : error
}
