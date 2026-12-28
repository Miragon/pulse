import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { Connection } from "../../src/host-kit/connections/connection.js"
import { LocalNudges } from "../../src/host-kit/live/local-nudges.js"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function engine(environment: string) {
  const forget = vi.fn()
  const connection = { badge: { environment }, definitions: { forget } } as unknown as Connection
  return { connection, forget }
}

function nudged() {
  const local = engine("local")
  const production = engine("production")
  const targets = [{ nudgeLocal: vi.fn() }, { nudgeLocal: vi.fn() }]
  const registry = { all: () => [local.connection, production.connection] }
  return { nudges: new LocalNudges(registry, targets), local, production, targets }
}

describe("the nudges of the dev loop", () => {
  test("outdate the processes of the local engines alone and reach every target", () => {
    const { nudges, local, production, targets } = nudged()

    nudges.nudge()

    expect(local.forget).toHaveBeenCalledOnce()
    expect(production.forget).not.toHaveBeenCalled()
    for (const target of targets) {
      expect(target.nudgeLocal).toHaveBeenCalledOnce()
    }
  })

  test("run at most every 5 s, one later trigger when they are over", () => {
    const { nudges, targets } = nudged()
    const reached = () => targets[0]?.nudgeLocal.mock.calls.length

    nudges.nudge()
    vi.advanceTimersByTime(1000)
    nudges.nudge()
    nudges.nudge()
    vi.advanceTimersByTime(3999)
    expect(reached()).toBe(1)
    vi.advanceTimersByTime(1)
    expect(reached()).toBe(2)

    nudges.nudge()
    vi.advanceTimersByTime(60_000)
    expect(reached()).toBe(3)
  })

  test("end with their host, the one that waits too", () => {
    const { nudges, targets } = nudged()
    nudges.nudge()
    nudges.nudge()

    nudges.dispose()
    vi.advanceTimersByTime(60_000)

    expect(targets[0]?.nudgeLocal).toHaveBeenCalledOnce()
  })
})
