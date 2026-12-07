/**
 * `engine_inspect_process_instance` as the server registers it over one Camunda 8 cluster (#841
 * M1), the kit's world as its runtime, patched per case: the tests of the cluster's inspection call
 * it as a client does and read its answer, or its tool error's text.
 */

import { vi } from "vitest"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { worldRuntime } from "./cluster-incidents.test-support.js"
import { ENGINE_INSPECT_PROCESS_INSTANCE } from "../tool-names.js"
import { clusterServer } from "../tools/test-support/cluster-server.js"

/** An inspection as the model reads it, or its tool error's text. */
export type Answered = Record<string, unknown> & { readonly error?: string }

/** The server over the kit's world patched by `patch`, each runtime it builds counted. */
export function serverOver(patch: Partial<ProcessRuntime> = {}) {
  const built = vi.fn(() => worldRuntime(patch))
  const { result } = clusterServer(built)
  const inspect = async (args: Record<string, unknown>): Promise<Answered> => {
    const answer = await result(ENGINE_INSPECT_PROCESS_INSTANCE, args)
    const text = answer.content.map((part) => part.text).join("")
    return answer.isError === true ? { error: text } : (JSON.parse(text) as Answered)
  }
  return { inspect, built }
}
