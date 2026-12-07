/**
 * The ticket draft of a real Camunda 8 cluster's incident (#841 M4), the check
 * c8-runtime.engine.test.ts runs on its seeded world: `engine_format_incident_issue` drafts
 * ORD-1002's open incident at its charge, the one the contract's incident search lists for that
 * instance, with its type, element and version, the instance's business key the cluster keeps
 * (`businessId`), the cluster as its engine, the worker's error text's first line as the message
 * and the whole text, a Java stack trace, as the stacktrace, so `unread` names nothing; a Camunda 7
 * incident's id is refused before anything is sent, and a key the cluster answers with its 404 as
 * unknown. The suite reads, never writes, so the reads compare one world.
 */

import { expect } from "vitest"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type { SeededWorld } from "@miragon/pulse-engine-core/testing"
import { ENGINE_FORMAT_INCIDENT_ISSUE } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"

/** A tool's call on the suite's server, its result as the client gets it. */
type ToolCall = (name: string, args: Record<string, unknown>) => Promise<unknown>

interface Draft {
  readonly title: string
  readonly body: string
  readonly unread: readonly string[]
}

/** A key of the cluster's own partition below every key it hands out: no incident has it. */
const UNKNOWN_KEY = "2251799813600001"

const textOf = (result: unknown) =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

/** ORD-1002's incident drafted, and the keys the cluster cannot draft refused, on `engine`. */
export async function incidentIssueOfCluster(
  call: ToolCall,
  engine: string,
  { runtime, world }: { readonly runtime: ProcessRuntime; readonly world: SeededWorld },
): Promise<void> {
  const instanceId = world.instanceIds["ORD-1002"]
  const { items } = await runtime.searchIncidents({ instanceId }, { limit: 10 })
  expect(items).toHaveLength(1)
  const [incident] = items
  if (incident === undefined) return
  const draft = feedPayload<Draft>(
    await call(ENGINE_FORMAT_INCIDENT_ISSUE, { engine, incidentId: incident.id }),
  )
  expect(draft.title).toBe(`[Bug]: Engine incident (${incident.type}) in pulse-order`)
  for (const row of [
    `| Incident ID | \`${incident.id}\` |`,
    `| Activity ID | \`${incident.elementId}\` |`,
    `| Process definition ID | \`${incident.definition.id}\` |`,
    `| Process instance ID | \`${instanceId}\` |`,
    "| Business key | `ORD-1002` |",
  ]) {
    expect(draft.body).toContain(row)
  }
  expect(draft.body).toContain("### Process Engine\nCamunda 8")
  const [message, ...trace] = incident.message.split("\n")
  expect(trace.length).toBeGreaterThan(0)
  expect(draft.body).toContain(`Engine message:\n\n\`\`\`\n${message}\n\`\`\``)
  expect(draft.body).toContain("Stacktrace (condensed — framework/JDK frames removed):")
  expect(draft.unread).toEqual([])
  const refusal = async (incidentId: string) =>
    textOf(await call(ENGINE_FORMAT_INCIDENT_ISSUE, { engine, incidentId }))
  expect(await refusal("inc-1")).toMatch(/^\[INVALID_SELECTION\] incidentId "inc-1" is no incident/)
  expect(await refusal(UNKNOWN_KEY)).toMatch(
    new RegExp(`^\\[UNKNOWN_INCIDENT\\] Incident "${UNKNOWN_KEY}" is not on engine "${engine}"`),
  )
}
