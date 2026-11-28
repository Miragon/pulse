import { describe, expect, it } from "vitest"
import type { StatusView } from "./status-command.js"
import { statusText } from "./text-views.js"

/**
 * `pulse status` per process (owner decision 2026-11-28, W2-5 of #689): a key in two tenants is
 * two definitions and two incident groups, its tenant in a column of its own beside the key; an
 * engine without tenants prints no such column.
 */

const definition = (tenantId: string | undefined, incidents: number) => ({
  key: "label",
  ...(tenantId === undefined ? {} : { tenantId }),
  latestVersion: 1,
  versions: 1,
  instances: 1,
  failedJobs: 0,
  incidents,
})

const group = (tenantId: string | undefined) => ({
  processDefinitionKey: "label",
  ...(tenantId === undefined ? {} : { tenantId }),
  activityId: "render",
  type: "failedJob",
  message: "Printer offline",
  count: 1,
  firstAt: "2026-01-01T10:00:00.000+0000",
  lastAt: "2026-01-01T10:00:00.000+0000",
  processInstanceIds: ["pi-1"],
  next: "pulse retry --process-definition-key label --activity-id render --dry-run",
})

function view(tenants: readonly (string | undefined)[]): StatusView {
  return {
    engine: { url: "http://h", version: "2.1.0", latencyMs: 3 },
    status: "warning",
    findings: [],
    definitions: tenants.map((tenant) => definition(tenant, 1)),
    incidents: tenants.map(group),
    rootIncidentsTotal: tenants.length,
    incidentsTotal: tenants.length,
    propagated: 0,
    externalTasks: [],
    jobs: { executable: 0, overdue: 0 },
    tasks: { open: 0 },
  }
}

/** The lines of the section titled `title`, its heading and rows. */
function sectionOf(text: string, title: string): string[] {
  const lines = text.split("\n")
  const start = lines.indexOf(title)
  const end = lines.indexOf("", start)
  return lines.slice(start + 1, end).map((line) => line.trimEnd())
}

describe("statusText: a key in two tenants", () => {
  it("prints a row per process, its tenant beside the key, none for the one without a tenant", () => {
    const text = statusText(view(["pulse-north", "pulse-south", undefined]), 160)

    expect(sectionOf(text, "Definitions:")).toEqual([
      "KEY    TENANT       VERSIONS  INSTANCES  INCIDENTS  FAILED JOBS",
      "label  pulse-north  1         1          1          0",
      "label  pulse-south  1         1          1          0",
      "label               1         1          1          0",
    ])
    expect(sectionOf(text, "Incidents:")[0]).toMatch(/^COUNT +KEY +TENANT +ACTIVITY +TYPE/)
    expect(sectionOf(text, "Incidents:").slice(1)).toEqual([
      expect.stringMatching(/^1 +label +pulse-north +render +failedJob/),
      expect.stringMatching(/^1 +label +pulse-south +render +failedJob/),
      expect.stringMatching(/^1 +label +render +failedJob/),
    ])
  })

  it("prints a tenant's retry as a plain line, its note on a line of its own below", () => {
    const retry = "pulse retry --process-definition-key label --activity-id render --dry-run"
    const text = statusText(
      {
        ...view(["pulse-north"]),
        findings: [
          {
            severity: "warning",
            code: "INCIDENTS",
            message: "1 failedJob incident at label/render in tenant pulse-north: Printer offline",
            next: retry,
            nextNote: "spans every tenant of the key",
          },
        ],
      },
      160,
    )

    expect(sectionOf(text, "Findings:").slice(1)).toEqual([
      `           next: ${retry}`,
      "           note: spans every tenant of the key",
    ])
  })

  it("prints no tenant column on an engine without tenants", () => {
    const text = statusText(view([undefined]), 160)

    expect(sectionOf(text, "Definitions:")[0]).toBe(
      "KEY    VERSIONS  INSTANCES  INCIDENTS  FAILED JOBS",
    )
    expect(text).not.toContain("TENANT")
  })
})
