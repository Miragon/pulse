/**
 * engine-core's `IncidentRetries` through the server's own `engine_retry_incident` (#842 S5), for
 * the retry laws of the connector's engine suites on either dialect (c7-retries.test-support.ts,
 * c8-retries.test-support.ts): the module's plugin over a configuration as the boot hands it, its
 * toolset `operations`, the tool called as a client calls it, so each retry runs as the
 * registrar's write with the reference its audit line names. A tool error reads back as the
 * contract's failure its code names, else an unexpected response.
 */
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { type IncidentRetries, RuntimeError, type RuntimeFailure } from "@miragon/pulse-engine-core"
import { engineModule } from "../../module.js"
import { ENGINE_RETRY_INCIDENT } from "../../tool-names.js"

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
 * The retry of `engine` as the plugin over `config` serves it in `operations`, on a server with
 * OAuth where `authenticated` (a cluster writes only there).
 */
export function toolRetries(
  config: Record<string, unknown>,
  engine: string,
  authenticated: boolean,
): IncidentRetries {
  const recording = recordingModuleServer()
  engineModule
    .createPlugin({ ...config, toolset: "operations" }, undefined, { authenticated })
    .register(recording.server)
  const tool = recording.tool(ENGINE_RETRY_INCIDENT)
  return {
    retryIncident: async (incidentId) => {
      const args = (tool.config.inputSchema as z.ZodObject).parse({ engine, incidentId })
      const result = await tool.call(args)
      const text = result.content.map((part) => part.text ?? "").join("")
      if (result.isError === true) throw new RuntimeError(failureOf(text), text)
    },
  }
}
