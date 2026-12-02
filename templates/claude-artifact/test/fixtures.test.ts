import { recordingFindings } from "@miragon/pulse-widget-shell/testing"
import { createPageReader, playRecording } from "@miragon/pulse-widget-shell/widgets"
import { describe, expect, it } from "vitest"
import { pageOf, variantOf } from "../fixtures/fixture.ts"
import { ownConnectorOf, PAGE_CONNECTORS } from "../scripts/connectors.ts"
import { variantReads } from "../src/data/page-reads.ts"
import { PAGE_TOOLS, VARIANT } from "../src/page.config.ts"
import { changedCalls, recordedAgain, replayOf } from "./recorded-again.ts"
import {
  RECORDING_FILES as FILES,
  PAGE_RECORDING,
  recordingNamed as fixtureOf,
} from "./recordings.ts"

/**
 * The recordings in fixtures/, each by the variant it names: it answers every call its variant's
 * reads make, on each connector of CONNECTORS, holds only what recording it again keeps
 * (test/fixtures-text.test.ts plants the dashboard's free text into it), and each call of it on
 * each connector takes the tool list that connector's server gave the recorder (`toolLists`,
 * widget-shell's `recordingFindings`). Those lists were written in the same run as the calls, so
 * this catches a recording edited by hand, not a server that changed since: `pnpm record --
 * --check` holds a recording to its servers now. A recording made before the lists holds none,
 * and its check shows as skipped, naming it, never as passed.
 */

/** The recordings that hold their servers' tool lists, and those made before the lists. */
const LISTED = FILES.filter((name) => fixtureOf(name).toolLists !== undefined)
const UNLISTED = FILES.filter((name) => !LISTED.includes(name))

/** The connectors of CONNECTORS beside the page's own, by name: a recorded call may name these. */
const OTHERS = PAGE_CONNECTORS.filter((each) => each !== ownConnectorOf(PAGE_CONNECTORS)).map(
  ({ name }) => name,
)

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
      const { callTool, now, timeZone } = replayOf(fixture)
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
      // A read that names the page's connector is recorded as the page's own, naming none, one of
      // another connector of CONNECTORS under its name.
      const named = fixture.calls.flatMap(({ connector }) => connector ?? [])
      expect(named.filter((connector) => !OTHERS.includes(connector))).toEqual([])
    },
  )

  for (const name of LISTED) {
    it(`${name}: each call takes the tool list its server gave the recorder`, () => {
      expect(recordingFindings(fixtureOf(name))).toEqual([])
    })
  }
  for (const name of UNLISTED) {
    it.skip(`${name} holds no tool list, recorded before them: record it again to check its calls`)
  }

  it("refuses a tool outside PAGE_TOOLS as the runtime refuses one the page does not declare", async () => {
    const { callTool } = playRecording(fixtureOf(PAGE_RECORDING), { tools: PAGE_TOOLS })
    await expect(callTool("engine_open_cockpit", {})).rejects.toMatchObject({
      code: "not_allowed",
      tool: "engine_open_cockpit",
    })
  })
})
