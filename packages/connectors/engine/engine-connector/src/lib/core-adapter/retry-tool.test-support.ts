/**
 * engine-core's write ports through the server's own contract tools, for the laws of the
 * connector's engine suites: `IncidentRetries` through `engine_retry_incident` (#842 S5) on either
 * dialect (c7-retries.test-support.ts, c8-retries.test-support.ts), `VariableChanges` through
 * `engine_change_variable` (#842 S9) on a cluster (c8-retries.test-support.ts). The module's plugin
 * over a configuration as the boot hands it, its toolset `operations`, the tool called as a client
 * calls it, so each write runs as the registrar's write with the reference its audit line names. A
 * tool error reads back as the contract's failure its code names, else an unexpected response.
 */
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import {
  type IncidentRetries,
  RuntimeError,
  type RuntimeFailure,
  type VariableChanges,
} from "@miragon/pulse-engine-core"
import { engineModule } from "../../module.js"
import { ENGINE_CHANGE_VARIABLE, ENGINE_RETRY_INCIDENT } from "../../tool-names.js"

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
function toolCall(config: Record<string, unknown>, name: string, authenticated: boolean) {
  const recording = recordingModuleServer()
  engineModule
    .createPlugin({ ...config, toolset: "operations" }, undefined, { authenticated })
    .register(recording.server)
  const tool = recording.tool(name)
  return async (input: Record<string, unknown>): Promise<void> => {
    const args = (tool.config.inputSchema as z.ZodObject).parse(input)
    const result = await tool.call(args)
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
