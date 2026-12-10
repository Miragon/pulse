import { correlateMessageInput, throwSignalInput } from "../schemas/index.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { toEngineVariables } from "@miragon/pulse-c7-core"
import { deliverMessage, throwSignal } from "@miragon/pulse-c7-client/sdk"
import { engineParamShape, withEngine } from "../lib/engine/with-engine.js"

export function registerMessageSignalTools(register: EngineToolRegistrar) {
  register({
    name: "engine_correlate_message",
    category: "messages-signals",
    description:
      "Correlate a message to a waiting catch event or a message start event; target it via processInstanceId, " +
      "businessKey or correlationKeys. Unless all=true the engine needs EXACTLY one match: several fail, and so does " +
      "none without a message start event.",
    annotations: { destructiveHint: false, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["processInstanceId"] },
    inputSchema: { ...correlateMessageInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) =>
      deliverMessage({
        client,
        body: {
          messageName: args.messageName,
          processInstanceId: args.processInstanceId,
          businessKey: args.businessKey,
          correlationKeys: toEngineVariables(args.correlationKeys),
          processVariables: toEngineVariables(args.processVariables),
          all: args.all,
          resultEnabled: args.resultEnabled,
        },
      }),
    ),
  })

  register({
    name: "engine_throw_signal",
    category: "messages-signals",
    description:
      "Throw a signal: an ENGINE-WIDE broadcast, not a targeted call. It triggers every matching signal catch event " +
      "in every running process instance and starts a new instance through every matching signal start event. " +
      "Cannot be undone or scoped to one instance (use engine_correlate_message for targeted delivery).",
    // Engine-wide side effects (admin-only via ADMIN_ONLY_TOOLS).
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: [] },
    plan: { requests: () => [{ method: "POST", path: "/signal" }] },
    inputSchema: { ...throwSignalInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await throwSignal({
        client,
        body: {
          name: args.name,
          variables: toEngineVariables(args.variables),
        },
      })
      return { success: true, signalName: args.name }
    }),
  })
}
