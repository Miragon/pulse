/**
 * An instance's own variables (`getInstanceVariables` of the engine contract): those of its process
 * scope, never one local to an element, as the engine stores them, raw (`RAW_VARIABLES_QUERY`, so
 * an Object variable whose class the engine lacks reads too), every value whole, since a Camunda 7
 * engine cuts none. While the instance runs, the runtime's map of its scope
 * (`GET /process-instance/{id}/variables`), with a name that variable of it alone, beside the
 * runtime's instance (`GET /process-instance/{id}`): the map answers the id of any execution, a
 * subprocess's with the variables local to it, while the instance GET finds a process instance
 * alone. Once it ended, or where it ends meanwhile, the history's rows
 * of its process scope (`GET /history/variable-instance`, by the name where one is asked), beside
 * the history's record of the instance, which tells an ended instance from an unknown one. Where
 * those rows hold none, the history's first variable row of the engine tells a scope without them
 * from a history that records none (history level ACTIVITY, the level below AUDIT): there the
 * variables are unknown, a failure `unsupported`, never none. None for an instance neither knows
 * and, without a request, for an id no engine assigns.
 */

import { type InstanceId, RuntimeError, type Variable } from "@miragon/pulse-engine-core"
import { JsonView } from "../json-view.js"
import type { EnginePort } from "../port.js"
import { historicVariableMap, RAW_VARIABLES_QUERY } from "../variables.js"
import { isEngineId } from "./engine-ids.js"
import { findUnlessGone } from "./find-unless-gone.js"
import { scopeVariablesOf } from "./instance-variables.js"

type VariableMap = Readonly<Record<string, unknown>>

const HISTORIC_VARIABLES = "getHistoricVariableInstances"

/** Reads the variables of an instance's own scope over the engine's port. */
export class InstanceVariableReader {
  constructor(private readonly port: EnginePort) {}

  /** The own variables of `instanceId`, `name`'s alone where one is asked; undefined for none. */
  async read(instanceId: InstanceId, name?: string): Promise<Variable[] | undefined> {
    if (!isEngineId(instanceId)) {
      return undefined
    }
    const running = await this.runningScope(instanceId)
    if (running === undefined) {
      return this.endedScope(instanceId, name)
    }
    return scopeVariablesOf(running).filter(
      (variable) => name === undefined || variable.name === name,
    )
  }

  /** The runtime's map of the scope of a process instance it runs; undefined for any other id. */
  private async runningScope(instanceId: string): Promise<VariableMap | undefined> {
    const [instance, scope] = await Promise.all([
      this.port.find("getProcessInstance", { pathArgs: [instanceId], query: {} }),
      findUnlessGone(
        this.port,
        "getProcessInstanceVariables",
        { pathArgs: [instanceId], query: RAW_VARIABLES_QUERY },
        (answer) => {
          JsonView.of(answer, "the variables of the instance")
          return answer as VariableMap
        },
      ),
    ])
    return instance === undefined ? undefined : scope
  }

  private async endedScope(instanceId: string, name?: string): Promise<Variable[] | undefined> {
    const [instance, rows] = await Promise.all([
      this.port.find("getHistoricProcessInstance", { pathArgs: [instanceId], query: {} }),
      this.port.list(HISTORIC_VARIABLES, {
        processInstanceId: instanceId,
        activityInstanceIdIn: instanceId,
        variableName: name,
        ...RAW_VARIABLES_QUERY,
      }),
    ])
    if (instance === undefined) {
      return undefined
    }
    if (rows.items.length === 0 && !(await this.historyHoldsVariables())) {
      throw new RuntimeError(
        "unsupported",
        `the engine's history holds no variable, as at history level ACTIVITY, which records none, so the variables of the ended instance ${instanceId} are unknown`,
      )
    }
    return scopeVariablesOf(historicVariableMap(rows.items, instanceId))
  }

  /** Whether the engine's history holds a variable of any instance: its first row, raw. */
  private async historyHoldsVariables(): Promise<boolean> {
    const { items } = await this.port.list(HISTORIC_VARIABLES, RAW_VARIABLES_QUERY, 1)
    return items.length > 0
  }
}
