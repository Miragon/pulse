import { isDeepStrictEqual } from "node:util"
import {
  createPageReader,
  playRecording,
  recordToolCalls,
  type RecordedToolCall,
} from "@miragon/pulse-widget-shell/widgets"
import { describe, expect, it } from "vitest"
import { pageOf, variantOf, type Fixture } from "../fixtures/fixture.ts"
import { VARIANT_READS } from "../src/data/page-reads.ts"
import type { ActivityCounts, ActivityRow, DiagramXml } from "../src/data/process-dashboard.ts"
import { RECORDED_READS } from "../src/data/recorded-reads.ts"
import { PAGE_TOOLS, VARIANT, VARIANT_TOOLS } from "../src/page.config.ts"
import {
  RECORDING_FILES as FILES,
  PAGE_RECORDING,
  recordingNamed as fixtureOf,
  recordingOf,
} from "./recordings.ts"

/** The tools a recording's variant calls, and so the ones its replay answers. */
const toolsOf = (fixture: Fixture) => VARIANT_TOOLS[variantOf(fixture)]

/** The reads of a recording's variant, by section. */
const readsOf = (fixture: Fixture) => VARIANT_READS[variantOf(fixture)]

/**
 * `fixture` recorded again from itself, as `pnpm record -- --from` records it in a page of its
 * variant: its free text kept only where the recording says it kept it (`keepText`, written by
 * `pnpm record -- --keep-text`).
 */
async function recordedAgain(fixture: Fixture) {
  const played = playRecording(fixture, { tools: toolsOf(fixture) })
  const again = recordToolCalls(played.callTool, {
    reads: RECORDED_READS,
    keepText: fixture.keepText === true,
  })
  const reader = createPageReader(again.callTool, played)
  for (const read of Object.values(readsOf(fixture))) await read(reader, pageOf(fixture))
  return again
}

/** The dashboard's recording the text checks plant into; none in a copy without one. */
const DASHBOARD = recordingOf("camunda7")

const byCall = (call: RecordedToolCall) => `${call.tool} ${JSON.stringify(call.arguments)}`
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null))

/** The calls, by tool and arguments, that recording `fixture` again changes, adds or drops. */
async function changedCalls(fixture: Fixture): Promise<string[]> {
  const { calls } = await recordedAgain(fixture)
  const keys = new Set([...fixture.calls, ...calls].map(byCall))
  const callOf = (list: readonly RecordedToolCall[], key: string) =>
    asJson(list.find((call) => byCall(call) === key))
  return [...keys].filter(
    (key) => !isDeepStrictEqual(callOf(fixture.calls, key), callOf(calls, key)),
  )
}

/** An activity with an engine's raw incident message, as `--keep-text` would keep it. */
const RAW_INCIDENT: ActivityRow = {
  activityId: "Activity_Planted",
  name: "Planted",
  running: 1,
  openTasks: 0,
  oldestOpenTask: null,
  incidents: 1,
  incidentsInCalledInstances: 0,
  failedJobs: 1,
  latestIncident: { message: "java.sql.SQLException: password=hunter2", at: "2026-11-24T00:00Z" },
  latestIncidentInCalledInstances: null,
}

/** `fixture` with `change` applied to the structured answer of each call of `tool`. */
function planted<T>(fixture: Fixture, tool: string, change: (answer: T) => T): Fixture {
  const calls = fixture.calls.map((call) =>
    call.tool === tool
      ? { ...call, result: { structuredContent: change(call.result.structuredContent as T) } }
      : call,
  )
  return { ...fixture, calls }
}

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
      const { callTool, now, timeZone } = playRecording(fixture, { tools: toolsOf(fixture) })
      const reader = createPageReader(callTool, { now, timeZone })
      for (const [section, read] of Object.entries(readsOf(fixture))) {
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
    },
  )

  it.runIf(DASHBOARD !== undefined)(
    "the check above fails on text kept as it came, unless the recording says it kept it",
    async () => {
      const fixture = DASHBOARD as Fixture
      const message = planted<ActivityCounts>(fixture, "engine_activity_counts", (counts) => ({
        ...counts,
        activities: [...counts.activities, RAW_INCIDENT],
      }))
      const diagram = "engine_get_process_definition_xml"
      const documentation = planted<DiagramXml>(fixture, diagram, ({ bpmn20Xml }) => ({
        bpmn20Xml: (bpmn20Xml ?? "").replace(
          /<((?:[\w.-]+:)?)process\b[^>]*>/,
          (tag, prefix: string) =>
            `${tag}<${prefix}documentation>Call Bob</${prefix}documentation>`,
        ),
      }))
      expect(documentation).not.toEqual(fixture)
      for (const [tool, kept] of [
        ["engine_activity_counts", message],
        [diagram, documentation],
      ] as const) {
        const changed = await changedCalls({ ...kept, keepText: false })
        expect(changed.filter((call) => call.startsWith(`${tool} `))).toHaveLength(1)
        expect(await changedCalls({ ...kept, keepText: true })).toEqual([])
      }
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
