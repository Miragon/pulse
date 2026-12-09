/**
 * engine-core's write ports through the server's own contract tools, for the laws of the
 * connector's engine suites: `IncidentRetries` through `engine_retry_incident` (#842 S5) on either
 * dialect (c7-retries.test-support.ts, c8-retries.test-support.ts), `VariableChanges` through
 * `engine_change_variable` (#842 S9) on a cluster (c8-retries.test-support.ts), and
 * `InstanceCancellations` through `engine_cancel_process_instance` (#842 S8) on either dialect. The
 * module's plugin over a configuration as the boot hands it, its toolset `operations` (`admin` for
 * the cancel, admin only), the tool called as a client calls it, a plan's token sent back as a
 * confirmed call sends it, so each write runs as the registrar's write with the reference its audit
 * line names. A call its input refuses reads back as rejected, as the server refuses it before its
 * handler runs (a blank reason for the cancel, W11 (a)); a tool error reads back as the contract's
 * failure its code names, else an unexpected response.
 */
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import {
  type IncidentRetries,
  type InstanceCancellations,
  RuntimeError,
  type RuntimeFailure,
  type VariableChanges,
} from "@miragon/pulse-engine-core"
import { engineModule } from "../../module.js"
import {
  ENGINE_CANCEL_PROCESS_INSTANCE,
  ENGINE_CHANGE_VARIABLE,
  ENGINE_RETRY_INCIDENT,
} from "../../tool-names.js"

const FAILURES: readonly RuntimeFailure[] = [
  "unreachable",
  "unauthorized",
  "forbidden",
  "misconfigured",
  "engineFailure",
  "unexpectedResponse",
  "rejected",
  "unsupported",
]

/** The contract's failure a tool error leads with, else an unexpected response. */
function failureOf(text: string): RuntimeFailure {
  const code = /^\[(\w+)\]/.exec(text)?.[1]
  return FAILURES.find((failure) => failure === code) ?? "unexpectedResponse"
}

/**
 * The tool `name` as the plugin over `config` serves it in `operations`, on a server with OAuth
 * where `authenticated` (a cluster writes only there): a call that fails throws the contract's
 * failure.
 */
function toolCall(
  config: Record<string, unknown>,
  name: string,
  authenticated: boolean,
  toolset = "operations",
) {
  const recording = recordingModuleServer()
  engineModule
    .createPlugin({ ...config, toolset }, undefined, { authenticated })
    .register(recording.server)
  const tool = recording.tool(name)
  return async (input: Record<string, unknown>): Promise<void> => {
    const checked = (tool.config.inputSchema as z.ZodObject).safeParse(input)
    if (!checked.success) {
      throw new RuntimeError(
        "rejected",
        `Invalid arguments for tool ${name}: ${checked.error.message}`,
      )
    }
    const args = checked.data
    const answer = await tool.call(args)
    const planToken = answer.structuredContent?.planToken
    const result = planToken === undefined ? answer : await tool.call({ ...args, planToken })
    const text = result.content.map((part) => part.text ?? "").join("")
    if (result.isError === true) throw new RuntimeError(failureOf(text), text)
  }
}

/** The retry of `engine` as the plugin over `config` serves it. */
export function toolRetries(
  config: Record<string, unknown>,
  engine: string,
  authenticated: boolean,
): IncidentRetries {
  const call = toolCall(config, ENGINE_RETRY_INCIDENT, authenticated)
  return { retryIncident: (incidentId) => call({ engine, incidentId }) }
}

/**
 * The variable change of `engine` as the plugin over `config` serves it. The tool takes no type: a
 * cluster keeps none, and on Camunda 7 it keeps the one the variable has.
 */
export function toolVariableChanges(
  config: Record<string, unknown>,
  engine: string,
  authenticated: boolean,
): VariableChanges {
  const call = toolCall(config, ENGINE_CHANGE_VARIABLE, authenticated)
  return {
    setVariable: (instanceId, { name, valueJson }) =>
      call({ engine, processInstanceId: instanceId, variableName: name, valueJson }),
  }
}

/** The cancel of `engine` as the plugin over `config` serves it in `admin`: its plan, then its write. */
export function toolCancels(
  config: Record<string, unknown>,
  engine: string,
  authenticated: boolean,
): InstanceCancellations {
  const call = toolCall(config, ENGINE_CANCEL_PROCESS_INSTANCE, authenticated, "admin")
  return {
    cancelInstance: (instanceId, reason) => call({ engine, processInstanceId: instanceId, reason }),
  }
}
