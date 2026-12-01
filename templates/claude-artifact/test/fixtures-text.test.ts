import { describe, expect, it } from "vitest"
import type { Fixture } from "../fixtures/fixture.ts"
import type { ActivityCounts, ActivityRow, DiagramXml } from "../src/data/process-dashboard.ts"
import { changedCalls, planted } from "./recorded-again.ts"
import { recordingOf } from "./recordings.ts"

/**
 * The dashboard's free text in a recording (test/fixtures.test.ts holds every recording to what
 * recording it again keeps): an incident's message or the diagram's documentation as it came
 * fails that check, unless the recording says `pnpm record -- --keep-text` kept it.
 */

/** The dashboard's recording the text checks plant into; none in a copy without one. */
const DASHBOARD = recordingOf("camunda7")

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

describe.runIf(DASHBOARD !== undefined)("the dashboard's recorded free text", () => {
  it("fails the recording check as it came, unless the recording says it kept it", async () => {
    const fixture = DASHBOARD as Fixture
    const message = planted<ActivityCounts>(fixture, "engine_activity_counts", (counts) => ({
      ...counts,
      activities: [...counts.activities, RAW_INCIDENT],
    }))
    const diagram = "engine_get_process_definition_xml"
    const documentation = planted<DiagramXml>(fixture, diagram, ({ bpmn20Xml }) => ({
      bpmn20Xml: (bpmn20Xml ?? "").replace(
        /<((?:[\w.-]+:)?)process\b[^>]*>/,
        (tag, prefix: string) => `${tag}<${prefix}documentation>Call Bob</${prefix}documentation>`,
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
  })
})
