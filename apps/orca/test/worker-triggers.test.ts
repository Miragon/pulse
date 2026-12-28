import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { Connection } from "@miragon/pulse-runtime-view/host-kit"
import { type TriggerParts, WorkerTriggers } from "../src/worker/worker-triggers.js"
import { FakeOrca } from "./fake-orca.js"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

function triggers() {
  const orca = new FakeOrca()
  const nudgeLocal = vi.fn()
  const forget = vi.fn()
  const connection = { badge: { environment: "local" }, definitions: { forget } }
  const running = new WorkerTriggers(orca.api(), {
    registry: { all: () => [connection as unknown as Connection], onDidChange: () => undefined },
    nudged: [{ nudgeLocal }],
  } as unknown as TriggerParts)
  running.register()
  const save = (path: string) => orca.hook("editor.save.before", { path })
  return { running, save, nudgeLocal, forget }
}

describe("a saved model", () => {
  test("nudges the local engines at once, and a later one when the 5 s are over", () => {
    const { running, save, nudgeLocal, forget } = triggers()

    save("notes.md")
    save("order.bpmn")
    vi.advanceTimersByTime(1000)
    save("order.bpmn")
    save("invoice.bpmn")
    expect(nudgeLocal).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(4000)
    expect(nudgeLocal).toHaveBeenCalledTimes(2)
    expect(forget).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(60_000)
    expect(nudgeLocal).toHaveBeenCalledTimes(2)
    running.dispose()
  })

  test("nudges nothing after the worker stopped", () => {
    const { running, save, nudgeLocal } = triggers()
    save("order.bpmn")
    save("order.bpmn")

    running.dispose()
    vi.advanceTimersByTime(60_000)

    expect(nudgeLocal).toHaveBeenCalledTimes(1)
  })
})
