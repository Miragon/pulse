import { describe, expect, it } from "vitest"
import { RECORDING_BEFORE_TOOL_LISTS as BEFORE } from "../protocol/recording-before-tool-lists.test-support.js"
import { createPageReader } from "./page-reads/page-reader.js"
import { recordedToolList } from "./record-tool-calls.js"
import { playRecording, type ToolRecording } from "./recording.js"

/**
 * The tool lists are additive: a recording made before them, origin/main's `first-line.json` of
 * the artifact template as it was, replays as it did, and so does the same recording once it
 * holds its server's list (its check: src/testing/recording-findings.test.ts).
 */

const DESK = { name: "desk_tickets_per_day", annotations: { readOnlyHint: true } }

/** What a page's read gets of the desk's tickets from `recording`, as the example page reads. */
async function ticketsOf(recording: ToolRecording) {
  const connector = "Support desk"
  const { callTool, now, timeZone } = playRecording(recording, { connector, tools: [DESK.name] })
  const reader = createPageReader(callTool, { now, timeZone, connector })
  return reader.call(DESK.name, { queue: "first-line", days: 14 }, { connector })
}

describe("a recording made before the tool lists", () => {
  it("replays as it did, and as it does once it holds its server's list", async () => {
    expect(BEFORE).not.toHaveProperty("toolLists")
    const tickets = await ticketsOf(BEFORE)
    expect(tickets).toMatchObject({ queueName: "First-line support", open: 37 })
    const listed = { ...BEFORE, toolLists: [recordedToolList([DESK], [DESK.name])] }
    expect(await ticketsOf(listed)).toEqual(tickets)
  })
})
