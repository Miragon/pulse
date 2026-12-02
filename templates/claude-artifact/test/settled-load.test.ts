import { execFile } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { afterAll, describe, expect, it } from "vitest"
import { pageOf, type Fixture } from "../fixtures/fixture.ts"
import { loadContradictions } from "../scripts/settled-load.ts"
import type { ActivityCounts, ProcessStats } from "../src/data/process-dashboard.ts"
import { VARIANT } from "../src/page.config.ts"
import { PAGE_RECORDING, recordingOf } from "./recordings.ts"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const FIXTURES = path.join(ROOT, "fixtures")
const fixtureOf = (name: string) =>
  JSON.parse(readFileSync(path.join(FIXTURES, name), "utf8")) as Fixture

/** `fixture` with `change` applied to the structured answer of each call of `tool`. */
function planted<T>(fixture: Fixture, tool: string, change: (answer: T) => T): Fixture {
  const calls = fixture.calls.map((call) =>
    call.tool === tool
      ? { ...call, result: { structuredContent: change(call.result.structuredContent as T) } }
      : call,
  )
  return { ...fixture, calls }
}

/**
 * The example's load as an engine still settling gives it: two more open incidents in the tiles
 * than at the activities, one instance more ended in the totals than per day and under the
 * durations.
 */
function unsettled(fixture: Fixture): Fixture {
  return planted<ProcessStats>(fixture, "engine_process_stats", (stats) => ({
    ...stats,
    now: { ...stats.now, incidents: stats.now.incidents + 2 },
    totals: { ...stats.totals, ended: (stats.totals.ended as number) + 1 },
  }))
}

/** The dashboard's recording, whose numbers the checks plant into; none in a copy without one. */
const DASHBOARD = recordingOf("camunda7")

const statsOf = (fixture: Fixture) =>
  fixture.calls.find((call) => call.tool === "engine_process_stats")?.result
    .structuredContent as ProcessStats

const scratch: string[] = []
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})

describe("a recorded load agrees with itself", () => {
  it("holds in every recording of fixtures/", () => {
    for (const name of readdirSync(FIXTURES).filter((file) => file.endsWith(".json"))) {
      expect(loadContradictions(fixtureOf(name).calls), name).toEqual([])
    }
  })

  it.runIf(DASHBOARD !== undefined)(
    "names each number an engine still settling gave twice apart",
    () => {
      const fixture = DASHBOARD as Fixture
      const stats = statsOf(fixture)
      const ended = stats.totals.ended as number
      const key = pageOf(fixture)
      expect(loadContradictions(unsettled(fixture).calls)).toEqual([
        `${key}: ${String(ended + 1)} instances ended in the totals, ${String(ended)} in the buckets of engine_process_stats`,
        `${key}: ${String(ended + 1)} instances ended in the totals, ${String(ended)} under the durations of engine_process_stats`,
        `${key}: ${String(stats.now.incidents + 2)} open incidents in engine_process_stats, ${String(stats.now.incidents)} at its activities in engine_activity_counts`,
      ])
    },
  )

  it.runIf(DASHBOARD !== undefined)(
    "compares no lower bound or unknown count, and no load without the call",
    () => {
      const fixture = unsettled(DASHBOARD as Fixture)
      const cut = planted<ProcessStats>(fixture, "engine_process_stats", (stats) => ({
        ...stats,
        totals: { ...stats.totals, ended: { atLeast: 1 } },
      }))
      expect(loadContradictions(cut.calls)).toEqual([expect.stringMatching(/open incidents/)])
      const withoutCounts = {
        ...fixture,
        calls: fixture.calls.filter((call) => call.tool !== "engine_activity_counts"),
      }
      expect(loadContradictions(withoutCounts.calls)).not.toContainEqual(
        expect.stringMatching(/open incidents/),
      )
      const oneVersion = planted<ActivityCounts>(fixture, "engine_activity_counts", (counts) => ({
        ...counts,
        activities: [],
      }))
      const versioned = oneVersion.calls.map((call) =>
        call.tool === "engine_activity_counts"
          ? { ...call, arguments: { ...call.arguments, version: 1 } }
          : call,
      )
      expect(loadContradictions(versioned)).not.toContainEqual(
        expect.stringMatching(/open incidents/),
      )
    },
  )

  it.runIf(DASHBOARD !== undefined)(
    "holds each connector's engine to itself alone, naming another connector's",
    () => {
      const fixture = DASHBOARD as Fixture
      // A second Pulse connector reads another engine: its counts are its own, never the page's.
      const settled = fixture.calls.filter((call) => call.tool === "engine_process_stats")
      const second = unsettled(fixture).calls.map((call) => ({ ...call, connector: "Pulse test" }))
      const lines = loadContradictions([...settled, ...second])
      expect(lines).toHaveLength(3)
      expect(lines.every((line) => line.startsWith(`Pulse test, ${pageOf(fixture)}: `))).toBe(true)
      // Its incidents at the activities never meet the page's own engine's open incidents.
      const busier = planted<ActivityCounts>(fixture, "engine_activity_counts", (answer) => ({
        ...answer,
        activities: [...answer.activities, { ...answer.activities[0], incidents: 5 }],
      }))
      const counts = busier.calls
        .filter((call) => call.tool === "engine_activity_counts")
        .map((call) => ({ ...call, connector: "Pulse test" }))
      expect(loadContradictions([...settled, ...counts])).toEqual([])
    },
  )

  // The recorder records the page's variant: the dashboard's numbers are the camunda7 page's.
  it.runIf(VARIANT === "camunda7")("is refused by the recorder, which writes nothing", async () => {
    // The recorder in a copy of the page's sources, so a recording it should refuse never lands
    // in fixtures/.
    const dir = mkdtempSync(path.join(tmpdir(), "settled-load-"))
    scratch.push(dir)
    for (const part of ["scripts", "src", "fixtures"]) {
      cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true })
    }
    symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "dir")
    const from = path.join(dir, "unsettled.json")
    writeFileSync(from, JSON.stringify(unsettled(fixtureOf(PAGE_RECORDING))))
    const written = path.join(dir, "fixtures", PAGE_RECORDING)
    rmSync(written)
    const failure = await promisify(execFile)(
      process.execPath,
      ["scripts/record.ts", "--from", from],
      { cwd: dir },
    ).then(
      () => undefined,
      (error: { code?: number; stderr?: string }) => error,
    )
    expect(failure?.code).toBe(1)
    expect(failure?.stderr).toContain(`${from} contradicts itself`)
    expect(failure?.stderr).toContain("open incidents in engine_process_stats")
    expect(existsSync(written)).toBe(false)
  })
})
