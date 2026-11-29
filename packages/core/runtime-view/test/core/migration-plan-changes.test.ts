import { describe, expect, test, vi } from "vitest"
import { CHARGE, REVIEW, openPlan, planText, same } from "./support/plan-fixture.js"
import { WaitGate } from "./support/wait-gate.js"

const FITS = planText(same(REVIEW, CHARGE))
const ON_V3 = planText(same(REVIEW, CHARGE), 3)
const TYPING = [planText(same(REVIEW), 3), planText(same(CHARGE), 3), planText([], 3), ON_V3]

function versionReads(calls: readonly string[]): number {
  return calls.filter((call) => call === "listVersions").length
}

describe("changes of the open document", () => {
  test("coalesce while you type under a problem, and the text they settle on reads the engine once", async () => {
    const opened = await openPlan(FITS)
    opened.source.text = ON_V3
    await opened.panel.changed()
    const reads = opened.fixture.calls.length

    const changes = TYPING.map((text) => {
      opened.source.text = text
      return opened.panel.changed()
    })
    await Promise.all(changes)

    expect(versionReads(opened.fixture.calls.slice(reads))).toBe(1)
    expect(opened.fixture.lastState()).toMatchObject({
      status: "failed",
      problem: { title: "local has no v3 of pulse-order." },
    })
  })

  test("wait until the text settles before they read anything", async () => {
    const gate = new WaitGate()
    const opened = await openPlan(FITS)
    opened.source.text = ON_V3
    vi.mocked(opened.fixture.context.wait).mockImplementation(gate.wait)
    const reads = opened.fixture.calls.length
    const reading = opened.source.reads

    const change = opened.panel.changed()
    await WaitGate.settle()
    expect(opened.fixture.calls.slice(reads)).toEqual([])
    expect(opened.source.reads).toBe(reading)
    expect(gate.delays).toEqual([300])

    await gate.open()
    await change
    expect(versionReads(opened.fixture.calls.slice(reads))).toBe(1)
  })

  test("that come while the engine reads wait for it and read once more for the newer text", async () => {
    const gate = new WaitGate()
    const opened = await openPlan(FITS)
    vi.mocked(opened.fixture.context.wait).mockImplementation(gate.wait)
    const reads = opened.fixture.calls.length

    opened.source.text = ON_V3
    const first = opened.panel.changed()
    await gate.open()
    opened.source.text = FITS
    const second = opened.panel.changed()
    const third = opened.panel.changed()
    await gate.open()
    await gate.open()
    await Promise.all([first, second, third])

    expect(gate.delays).toEqual([300, 300, 300])
    expect(versionReads(opened.fixture.calls.slice(reads))).toBe(2)
    expect(opened.fixture.lastState()).toMatchObject({ status: "ready" })
  })
})
