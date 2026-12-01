import { createPageReader, playRecording } from "@miragon/pulse-widget-shell/widgets"
import { describe, expect, it } from "vitest"
import { pageOf, variantOf } from "../fixtures/fixture.ts"
import { variantReads } from "../src/data/page-reads.ts"
import { CONNECTOR_NAME, PAGE_TOOLS, VARIANT } from "../src/page.config.ts"
import { changedCalls, recordedAgain, toolsOf } from "./recorded-again.ts"
import {
  RECORDING_FILES as FILES,
  PAGE_RECORDING,
  recordingNamed as fixtureOf,
} from "./recordings.ts"

/**
 * The recordings in fixtures/, each by the variant it names: it answers every call its variant's
 * reads make, and holds only what recording it again keeps (test/fixtures-text.test.ts plants the
 * dashboard's free text into it).
 */

describe("the recorded fixtures", () => {
  it("hold the page's recording, named by PAGE_KEY, recorded for the page's variant", () => {
    expect(FILES).toContain(PAGE_RECORDING)
    expect(variantOf(fixtureOf(PAGE_RECORDING))).toBe(VARIANT)
  })

  it.each(FILES)(
    "%s: answers every call its variant's reads make, through the page's reader",
    async (name) => {
      const fixture = fixtureOf(name)
      expect(name).toBe(`${pageOf(fixture)}.json`)
      const { reads } = await variantReads(variantOf(fixture))
      const { callTool, now, timeZone } = playRecording(fixture, {
        tools: toolsOf(fixture),
        connector: CONNECTOR_NAME,
      })
      const reader = createPageReader(callTool, { now, timeZone })
      for (const [section, read] of Object.entries(reads)) {
        await expect(read(reader, pageOf(fixture)), section).resolves.toBeDefined()
      }
    },
  )

  it.each(FILES)(
    "%s: holds only what the page reads, as pnpm record keeps it, its text as it says",
    async (name) => {
      const fixture = fixtureOf(name)
      // Recorded again from itself, a recording changes not a byte: one that holds a field the
      // page does not read or what the diagram's engine runs would, and so would an incident's
      // message or the diagram's documentation as it came, unless the recording says keepText.
      expect(await changedCalls(fixture)).toEqual([])
      expect((await recordedAgain(fixture)).lacking).toEqual([])
      expect(JSON.stringify(fixture)).not.toContain("extensionElements")
      // A read that names the page's connector is recorded as the page's own, naming none.
      expect(fixture.calls.filter((call) => call.connector !== undefined)).toEqual([])
    },
  )

  it("refuses a tool outside PAGE_TOOLS as the runtime refuses one the page does not declare", async () => {
    const { callTool } = playRecording(fixtureOf(PAGE_RECORDING), { tools: PAGE_TOOLS })
    await expect(callTool("engine_open_cockpit", {})).rejects.toMatchObject({
      code: "not_allowed",
      tool: "engine_open_cockpit",
    })
  })
})
