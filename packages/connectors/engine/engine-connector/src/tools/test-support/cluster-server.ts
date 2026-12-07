/**
 * The engine module as the server registers it over one Camunda 8 cluster alone (#767, slice B6),
 * read-only, whose runtime the test builds per read: the tests of a cluster's `engine_status` and
 * its verdict feed call its tools as a client does and read their payloads, or their tool errors,
 * and those of its incident's ticket draft (#841 M4) with the profile's Operate address and the
 * operator's repository, and the prompt it registers.
 */

import { expect } from "vitest"
import type { z } from "zod"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { createEngineRegistry } from "../../lib/engine/resolve-engine.js"
import { createPlugin } from "../../plugin.js"
import { feedPayload } from "./feed-payload.js"

/** The cluster's profile. */
const CLUSTER_ENGINE = {
  id: "c8",
  baseUrl: "https://c8.example/v2",
  flavor: "camunda8" as const,
}

/** What else a test configures: the profile's `cockpitUrl`, the operator's issue repository. */
interface ClusterOptions {
  readonly cockpitUrl?: string
  readonly incidentIssueRepository?: string
}

/** The server over the cluster `c8`, whose runtime `runtime` builds, critical from `critical`. */
export function clusterServer(
  runtime: () => ProcessRuntime,
  critical?: number,
  { cockpitUrl, incidentIssueRepository }: ClusterOptions = {},
) {
  const engine = { ...CLUSTER_ENGINE, ...(cockpitUrl === undefined ? {} : { cockpitUrl }) }
  const registry = createEngineRegistry([engine], () => expect.fail("no Camunda 7 client"), {
    contractRuntime: () => runtime,
  })
  const recording = recordingModuleServer()
  createPlugin(
    {
      engines: [engine],
      toolset: "read-only",
      ...(critical === undefined ? {} : { healthThresholds: { criticalIncidents: critical } }),
      ...(incidentIssueRepository === undefined ? {} : { incidentIssueRepository }),
    },
    registry,
  ).register(recording.server)
  /** A tool's result as a client gets it, a tool error included: what a view's host hands it. */
  const result = async (name: string, args: Record<string, unknown> = {}) => {
    const tool = recording.tool(name)
    return (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as {
      isError?: boolean
      content: Array<{ type: "text"; text: string }>
      structuredContent?: Record<string, unknown>
    }
  }
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const answer = await result(name, args)
    expect(answer.isError, JSON.stringify(answer)).not.toBe(true)
    return feedPayload<Record<string, unknown>>(answer)
  }
  /** A view tool's facts for the model: its text, as JSON. */
  const facts = async (name: string, args: Record<string, unknown> = {}) => {
    const tool = recording.tool(name)
    const result = await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))
    expect((result as { isError?: boolean }).isError, JSON.stringify(result)).not.toBe(true)
    const [first] = (result as { content: Array<{ text?: string }> }).content
    return JSON.parse(first?.text ?? "null") as Record<string, unknown>
  }
  return { call, facts, result, prompts: recording.prompts }
}
