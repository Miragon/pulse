/**
 * How long the gap of the model's instance list stands (instance-list-form.ts), on the wire: it is
 * judged by the definition statistics, which their own floor keeps 30 s and another view may have
 * read before, so it goes with that read and never outlives it.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { resolveEngine } from "../../lib/engine/resolve-engine.js"
import { worldReply } from "../../tools/test-support/engine-world.js"
import {
  type FakeEngine,
  registryFor,
  startFakeEngine,
} from "../../tools/test-support/fake-engine.js"
import { readStatistics } from "../statistics-floor.js"
import { buildInstanceListForm } from "./instance-list-form.js"

const NOW = Date.parse("2026-11-27T09:00:00.000Z")

const engines: FakeEngine[] = []
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

describe("the history gap over statistics another view read", () => {
  it("goes 30 s after that read, never 30 s after its own", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const engine = await startFakeEngine({}, worldReply)
    engines.push(engine)
    const resolved = resolveEngine("fake", registryFor(engine))
    const statistics = () =>
      engine.requests.filter(({ path }) => path === "/process-definition/statistics").length
    await readStatistics(resolved.client)

    vi.setSystemTime(NOW + 20_000)
    await buildInstanceListForm(resolved, { scope: "all" })
    vi.setSystemTime(NOW + 29_999)
    await buildInstanceListForm(resolved, { scope: "all" })
    expect(statistics()).toBe(1)

    vi.setSystemTime(NOW + 30_000)
    await buildInstanceListForm(resolved, { scope: "all" })
    expect(statistics()).toBe(2)
  })
})
