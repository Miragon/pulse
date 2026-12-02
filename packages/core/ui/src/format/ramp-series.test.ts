import { describe, expect, it } from "vitest"
import { rampSeriesFindings, type ChartSeries } from "./index.js"

/**
 * The ramp check a page runs on its series before it draws: two series on the blue ramp, any
 * number in red for open incidents or the page's one alarm instead (owner decision K3 of #768),
 * and no other kind, as the charts themselves hold it.
 */
const series = (...keys: string[]): ChartSeries[] => keys.map((key) => ({ key, label: key }))
const incidents = (key: string): ChartSeries => ({ key, label: key, kind: "incident" })
const alarm = (key: string): ChartSeries => ({ key, label: key, kind: "alarm" })

describe("rampSeriesFindings", () => {
  it("finds nothing in no series, one, or two on the ramp beside any incident series", () => {
    expect(rampSeriesFindings([])).toEqual([])
    expect(rampSeriesFindings(series("started"))).toEqual([])
    expect(
      rampSeriesFindings([
        incidents("own"),
        ...series("started"),
        incidents("called"),
        ...series("ended"),
        incidents("more"),
      ]),
    ).toEqual([])
  })

  it("names every series past the ramp's two, in their order, and what to do instead", () => {
    expect(rampSeriesFindings(series("a", "b", "c", "d"), "BarChart")).toEqual([
      {
        key: "c",
        rule: "ramp",
        message:
          'BarChart draws at most 2 series on the blue ramp, plus incidents or the page\'s alarm in red, and "c" is past them. Split the chart into small multiples of a ChartGroup, or show the shares as MeterRows.',
      },
      {
        key: "d",
        rule: "ramp",
        message:
          'BarChart draws at most 2 series on the blue ramp, plus incidents or the page\'s alarm in red, and "d" is past them. Split the chart into small multiples of a ChartGroup, or show the shares as MeterRows.',
      },
    ])
  })

  it('says "A chart" where it is not told which', () => {
    expect(rampSeriesFindings(series("a", "b", "c")).map((f) => f.message)).toEqual([
      'A chart draws at most 2 series on the blue ramp, plus incidents or the page\'s alarm in red, and "c" is past them. Split the chart into small multiples of a ChartGroup, or show the shares as MeterRows.',
    ])
  })

  it("keeps red for open incidents and the page's alarm: another kind is a finding, and counts on the ramp", () => {
    const fromData = [
      { key: "late", label: "Late", kind: "danger" },
      { key: "ok", label: "Fine", kind: "success" },
      { key: "more", label: "More" },
    ] as unknown as ChartSeries[]
    expect(rampSeriesFindings(fromData, "LineChart")).toEqual([
      {
        key: "late",
        rule: "kind",
        message:
          'LineChart draws "late" of kind "danger" on the blue ramp: red is for open incidents (kind "incident") and the page\'s alarm (kind "alarm") only, and no other kind exists.',
      },
      {
        key: "ok",
        rule: "kind",
        message:
          'LineChart draws "ok" of kind "success" on the blue ramp: red is for open incidents (kind "incident") and the page\'s alarm (kind "alarm") only, and no other kind exists.',
      },
      expect.objectContaining({ key: "more", rule: "ramp" }),
    ])
  })

  it("names a kind that is no text by its type", () => {
    const fromData = [{ key: "n", label: "N", kind: 1 }] as unknown as ChartSeries[]
    expect(rampSeriesFindings(fromData).map((f) => f.message)).toEqual([
      'A chart draws "n" of kind number on the blue ramp: red is for open incidents (kind "incident") and the page\'s alarm (kind "alarm") only, and no other kind exists.',
    ])
  })

  it("takes the page's alarm in red beside two series on the ramp, outside the ramp's count", () => {
    const shipments = [...series("shipped"), alarm("late"), ...series("returned")]
    expect(rampSeriesFindings(shipments)).toEqual([])
  })

  it("refuses the page's alarm beside open incidents, either first, naming both and the chart", () => {
    const after = [incidents("incidents"), ...series("a"), alarm("late")]
    expect(rampSeriesFindings(after, "BarChart")).toEqual([
      {
        key: "late",
        rule: "red",
        message:
          'BarChart draws "late" of kind "alarm" beside "incidents" of kind "incident": a chart draws the page\'s alarm alone in red, never beside open incidents or a second alarm, which would read as one. Draw the alarm in a chart of its own.',
      },
    ])
    const before = [alarm("late"), incidents("own"), incidents("called")]
    const findings = rampSeriesFindings(before, "LineChart")
    expect(findings.map((f) => [f.key, f.rule])).toEqual([
      ["own", "red"],
      ["called", "red"],
    ])
    expect(findings[0]?.message).toMatch(
      /^LineChart draws "own" of kind "incident" beside "late" of kind "alarm"/,
    )
  })

  it("refuses a second alarm, since a page names one, and keeps incidents beside each other", () => {
    const findings = rampSeriesFindings([alarm("late"), alarm("lost")])
    expect(findings.map((f) => [f.key, f.rule])).toEqual([["lost", "red"]])
    expect(findings[0]?.message).toMatch(
      /^A chart draws "lost" of kind "alarm" beside "late" of kind "alarm"/,
    )
    expect(rampSeriesFindings([incidents("own"), incidents("called")])).toEqual([])
  })

  it("reads a kind of null, as JSON writes none, as no kind", () => {
    const fromData = [
      { key: "a", label: "A", kind: null },
      ...series("b"),
    ] as unknown as ChartSeries[]
    expect(rampSeriesFindings(fromData)).toEqual([])
  })
})
