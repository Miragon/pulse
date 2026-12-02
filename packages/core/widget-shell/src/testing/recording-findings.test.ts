import { describe, expect, it } from "vitest"
import type { RecordedToolList, ToolRecording } from "../protocol/recording-format.js"
import { recordingFindings } from "./recording-findings.js"
import { RECORDING_BEFORE_TOOL_LISTS as BEFORE } from "../protocol/recording-before-tool-lists.test-support.js"

/**
 * A copy's recording held to the tools its servers listed: the recorded list of each server, the
 * page's own and one beside it, and a server's list now where a copy runs one; a recording made
 * before the lists holds nothing but what a list now says (its replay:
 * src/ui/recording.before-tool-lists.test.ts).
 */

const DESK = {
  name: "desk_tickets_per_day",
  inputSchema: {
    type: "object",
    properties: { queue: { type: "string" }, days: { type: "integer" } },
    required: ["queue"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: { open: { type: ["integer", "null"] } },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true },
}
const CRM = { name: "crm_deals", annotations: { readOnlyHint: true } }

const RECORDING: ToolRecording = {
  asOf: "2026-12-01T20:45:36.519Z",
  timeZone: "Europe/Berlin",
  calls: [
    {
      tool: DESK.name,
      arguments: { queue: "q", days: 14 },
      result: { structuredContent: { open: 3 } },
    },
    { tool: CRM.name, arguments: {}, result: { structuredContent: {} }, connector: "Acme CRM" },
  ],
  toolLists: [{ tools: [DESK] }, { connector: "Acme CRM", tools: [CRM] }],
}

/** `RECORDING` with its desk call's arguments and answer replaced. */
const withDeskCall = (args: Record<string, unknown>, structuredContent: unknown) => ({
  ...RECORDING,
  calls: [{ tool: DESK.name, arguments: args, result: { structuredContent } }, RECORDING.calls[1]],
})

describe("recordingFindings", () => {
  it("passes a recording its recorded lists take, a list per connection", () => {
    expect(recordingFindings(RECORDING)).toEqual([])
  })

  it("names each call that breaks its server's recorded list, by tool and connection, once", () => {
    const broken = withDeskCall({ days: "14", queue: "q", note: 1 }, { open: "3", extra: 1 })
    const twice = { ...broken, calls: [...broken.calls, broken.calls[0]] }
    const lists = [{ tools: [DESK] }, { connector: "Acme CRM", tools: [{ name: CRM.name }] }]
    expect(recordingFindings({ ...twice, toolLists: lists })).toEqual([
      "desk_tickets_per_day passes days as string, where the input schema takes integer (recorded tool list)",
      "desk_tickets_per_day passes note, which the input schema does not take (additionalProperties: false) (recorded tool list)",
      "desk_tickets_per_day answers with open as string, where the output schema takes integer or null (recorded tool list)",
      "desk_tickets_per_day answers with extra, which the output schema does not name (additionalProperties: false) (recorded tool list)",
      "crm_deals on Acme CRM is not marked read-only (readOnlyHint: true), and a page calls only tools that read (recorded tool list)",
    ])
  })

  it("names a tool its server's list lacks, and a server the recording holds no list of", () => {
    const toolLists: RecordedToolList[] = [{ tools: [] }]
    expect(recordingFindings({ ...RECORDING, toolLists })).toEqual([
      "desk_tickets_per_day is missing from the recorded tool list, so the call fails",
      "crm_deals on Acme CRM: the recording holds no tool list of its server, so nothing holds " +
        "the call: record the page again",
    ])
  })

  it("holds the calls to each server's list now too, where it changed since the recording", () => {
    const changed = { ...DESK, inputSchema: { ...DESK.inputSchema, required: ["queue", "team"] } }
    const listed = [{ tools: [changed] }, { connector: "Acme CRM", tools: [] }]
    expect(recordingFindings(RECORDING, { listed })).toEqual([
      "desk_tickets_per_day lacks the required team (tool list now)",
      "crm_deals on Acme CRM is missing from the tool list now, so the call fails",
    ])
    // A connection the list now leaves out is held to its recorded list alone.
    expect(recordingFindings(RECORDING, { listed: [{ tools: [DESK] }] })).toEqual([])
  })
})

describe("a recording made before the tool lists", () => {
  it("holds nothing but what a server's list now says of its calls", () => {
    expect(BEFORE).not.toHaveProperty("toolLists")
    expect(recordingFindings(BEFORE)).toEqual([])
    expect(recordingFindings(BEFORE, { listed: [{ tools: [DESK] }] })).toEqual([
      "desk_tickets_per_day answers with queueName, which the output schema does not name " +
        "(additionalProperties: false) (tool list now)",
      "desk_tickets_per_day answers with readAt, which the output schema does not name " +
        "(additionalProperties: false) (tool list now)",
      "desk_tickets_per_day answers with waitingOnCustomer, which the output schema does not " +
        "name (additionalProperties: false) (tool list now)",
      "desk_tickets_per_day answers with days, which the output schema does not name " +
        "(additionalProperties: false) (tool list now)",
    ])
  })
})
