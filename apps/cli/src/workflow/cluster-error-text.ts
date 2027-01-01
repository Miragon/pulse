/**
 * Why `pulse inspect` and `pulse wait` find no instance of a Camunda 8 cluster, as the CLI's errors: the codes and
 * exits of Camunda 7's (error-text.ts), in words that hold on a cluster. A hint names no command
 * that refuses a cluster and no history level, says that a cluster answers as exported, and offers
 * no `--latest` where the selection stays open: it takes the one candidate or refuses again. Pure.
 */

import type { ClusterAmbiguity, ClusterRefusal } from "../engine-port/cluster-inspection.js"
import { PulseCliError, usageError } from "../errors.js"
import { capitalized, filterText, READY_COMMANDS } from "./error-text.js"
import type { Selection } from "./select.js"

const AS_EXPORTED =
  "A cluster answers as exported: an instance started a moment ago may show on a later run only."

/** What hides whether more than the candidates match, by c8-core's code. */
const UNSETTLED = {
  "one-of-more":
    "every match read is the one candidate or an instance it called, and the cluster holds more",
  "newest-all-called":
    "each of the most recently started matches is an instance that another match called",
} as const

/** An id that no cluster gives an instance, refused before anything is sent. */
export function foreignInstanceId(id: string): PulseCliError {
  return usageError(
    `"${id}" is no process instance key of a Camunda 8 cluster`,
    "A key is a number such as 2251799813685249. The id of a Camunda 7 instance needs the profile of its engine (--profile).",
  )
}

/** The command that selects: `wait` takes no `--latest` on a cluster. */
type SelectingCommand = "inspect" | "wait"

/** The ways to narrow `selection` that it does not take yet. */
function waysOn(
  selection: Selection,
  { unsettled }: ClusterAmbiguity,
  command: SelectingCommand,
): string[] {
  const { businessKey, processDefinitionKey, latest } = selection
  return [
    ...(processDefinitionKey === undefined
      ? ["narrow the selection with --process-definition-key <BPMN process id>"]
      : []),
    ...(businessKey === undefined ? ["narrow the selection with --business-key <key>"] : []),
    ...(latest || unsettled !== undefined || command === "wait"
      ? []
      : ["take the most recently started one with --latest"]),
  ]
}

function ambiguous(
  selection: Selection,
  reason: ClusterAmbiguity,
  command: SelectingCommand,
): PulseCliError {
  const { candidates, more, unsettled } = reason
  const both = selection.businessKey !== undefined && selection.processDefinitionKey !== undefined
  const count = more ? `more than ${candidates.length}` : String(candidates.length)
  const found =
    unsettled === undefined
      ? `${both ? "match" : "matches"} ${count} process instances`
      : `${both ? "leave" : "leaves"} open which process instance: ${UNSETTLED[unsettled]}`
  const words = (selection.options ?? []).map((word) => ` ${word}`).join("")
  const ready = candidates
    .slice(0, READY_COMMANDS)
    .map(({ id }) => `pulse ${command} ${id}${words}`)
  const ways = waysOn(selection, reason, command).map((way) => `, or ${way}`)
  return new PulseCliError("USAGE", `${capitalized(filterText(selection))} ${found}`, {
    hint: `Choose one: ${ready.join(", ")}${ways.join("")}.`,
    data: { candidates },
  })
}

/** The CLI's error of the cluster's `refusal` of `selection`. */
export function clusterRefusal(
  refusal: ClusterRefusal,
  selection: Selection,
  command: SelectingCommand = "inspect",
): PulseCliError {
  switch (refusal.kind) {
    case "instance-missing":
      return new PulseCliError(
        "NOT_FOUND",
        `The cluster has no process instance ${refusal.id}, running or ended`,
        { hint: AS_EXPORTED },
      )
    case "selection-not-found":
      return new PulseCliError("NOT_FOUND", `No process instance with ${filterText(selection)}`, {
        hint: `Check the filters: --process-definition-key takes a BPMN process id. ${AS_EXPORTED}`,
      })
    case "selection-ambiguous":
      return ambiguous(selection, refusal, command)
  }
}
