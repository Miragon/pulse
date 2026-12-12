/**
 * The inspection of an instance for its detail: `loadInstance`'s rounds (with variables and stack
 * traces, without history) and, in parallel, the path the history recorded, read whole
 * (`POST /history/activity-instance` in the history's one total order, `INSTANCE_HISTORY_ORDER`,
 * so no page boundary repeats or skips a step, each step checked for where and when it ran).
 * The history option of `loadInstance` would read every historic incident of the instance on each
 * live refresh too, so the path is read here. The path of an instance that no longer runs is read
 * once more after the rounds, so one that ended during them shows its whole path. The view
 * guarantees the version of the instance's definition and names the version of each running
 * instance of its tree the runtime lists.
 */

import { RuntimeError } from "@miragon/pulse-engine-core"
import { isWorkflowError } from "../errors.js"
import { type InspectOptions, loadInstanceData } from "../inspect.js"
import type { EnginePort } from "../port.js"
import { records } from "../records.js"
import { instanceView, isLiveState } from "../snapshot.js"
import { instanceHistoryQuery } from "../sorting.js"
import { timelineOf } from "../timeline.js"
import type { DefinitionView, InstanceView, TimelineEntry } from "../types.js"
import { compact } from "../util.js"
import { JsonView } from "../json-view.js"
import { type InspectedTasks, inspectedTasksOf } from "./inspected-tasks.js"
import { readAll } from "./read-all.js"
import { type DefinitionsByInstance, treeVersionsOf } from "./tree-versions.js"

/**
 * The instance view of `loadInstance` with the version of its definition, the version each running
 * instance of its tree runs as the runtime lists it (`versions`, by instance id), the creation and
 * priority of its tree's open user tasks (`tasks`, by task id), its path and the variable map of
 * its process scope as the engine answered it, each value with its type (`variableMap`, #919):
 * the view's own `variables` flatten the plain types, a value without its type.
 */
export type InspectView = InstanceView & {
  readonly definition: DefinitionView & { readonly version: number }
  readonly versions: DefinitionsByInstance
  readonly tasks: InspectedTasks
  readonly timeline: readonly TimelineEntry[]
  readonly variableMap?: Readonly<Record<string, unknown>>
}

/** What inspects an instance for its detail: undefined for an instance the engine does not know. */
export interface Inspection {
  inspect(id: string): Promise<InspectView | undefined>
}

const WITHOUT_HISTORY: InspectOptions = { variables: true, history: false, stacktrace: true }

/** The value of a settled read; a failed read throws its failure. */
function valueOf<Value>(result: PromiseSettledResult<Value>): Value {
  if (result.status === "rejected") {
    throw result.reason
  }
  return result.value
}

/** `definition` with its version; a definition the engine does not list has none. */
function listed(definition: DefinitionView): DefinitionView & { readonly version: number } {
  const { version } = definition
  if (version === undefined) {
    throw new RuntimeError("unexpectedResponse", `definition ${definition.id} is missing`)
  }
  return { ...definition, version }
}

/** Inspects an instance over the engine's port. */
export class InstanceInspection implements Inspection {
  constructor(private readonly port: EnginePort) {}

  /** The view of instance `id`; undefined when neither the runtime nor the history knows it. */
  async inspect(id: string): Promise<InspectView | undefined> {
    const [view, path] = await Promise.allSettled([this.instanceView(id), this.pathOf(id)])
    const instance = valueOf(view)
    if (instance === undefined) {
      return undefined
    }
    return {
      ...instance,
      definition: listed(instance.definition),
      // A running instance's path the parallel read holds whole; an ended one's is read once more.
      timeline: isLiveState(instance.state) ? valueOf(path) : await this.pathOf(id),
    }
  }

  private async instanceView(
    id: string,
  ): Promise<(InstanceView & Pick<InspectView, "versions" | "tasks" | "variableMap">) | undefined> {
    try {
      const data = await loadInstanceData(this.port, id, WITHOUT_HISTORY)
      return {
        ...instanceView(data),
        versions: treeVersionsOf(data),
        tasks: inspectedTasksOf(data.tasks),
        ...compact({ variableMap: data.variables }),
      }
    } catch (error: unknown) {
      if (isWorkflowError(error) && error.reason.kind === "instance-missing") {
        return undefined
      }
      throw error
    }
  }

  private async pathOf(id: string): Promise<TimelineEntry[]> {
    const rows = await readAll(
      this.port,
      "queryHistoricActivityInstances",
      {},
      instanceHistoryQuery(id),
    )
    for (const step of JsonView.listOf(rows, "activity instance")) {
      step.requiredString("activityId")
      step.requiredString("startTime")
    }
    return timelineOf(records(rows), [])
  }
}
