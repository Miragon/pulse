/**
 * How long a Camunda 7 list by variable conditions stands once it waited for its engine's turn
 * (data/screens/instance-list-data.ts), on the server's own wire through `engine_get_screen`: its
 * 30 s run from the start of its reading, when the turn came, not from its call before the wait and
 * not from its answer, so a list that reads longer than 30 s is not kept. That lists by conditions
 * read one at a time is held in screens.variables.c7.wire.test.ts.
 */

import { VARIABLE_COUNT_MOST } from "@miragon/pulse-c7-core/runtime"
import type { InstanceListData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ScreenFormData } from "../data/json-forms.js"
import { registerScreenTools } from "./screens.js"
import {
  callTool,
  captureTools,
  type FakeEngine,
  type FakeReply,
  type RecordedRequest,
  registryFor,
  startFakeEngine,
} from "./test-support/fake-engine.js"

const NOW = Date.parse("2026-12-01T09:00:00.000Z")
const VERSION = "order:3:a1"

const tools = captureTools(registerScreenTools)

const engines: FakeEngine[] = []
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }))
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** The time `ms` after the test's start. */
const at = (ms: number) => void vi.setSystemTime(NOW + ms)

/** The value of a request's variable condition, where its body names one. */
const valueOf = (request: RecordedRequest) =>
  (request.body as { variables?: { value?: unknown }[] } | undefined)?.variables?.[0]?.value

/** Whether a request is a list's page, not a count's row past the cap. */
const isPage = ({ path, query }: RecordedRequest) =>
  path === "/history/process-instance" && query.firstResult !== String(VARIABLE_COUNT_MOST)

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

/** An engine that answers a list by the value `held` once `release` was called for it. */
async function engineHolding(...held: readonly number[]) {
  const gates = new Map(held.map((value) => [value, deferred()]))
  const engine = await startFakeEngine({}, async (request): Promise<FakeReply> => {
    await gates.get(valueOf(request) as number)?.promise
    return { body: request.path.endsWith("/count") ? { count: 1 } : [] }
  })
  engines.push(engine)
  const registry = registryFor(engine)
  const config = tools.get("engine_get_screen")
  if (!config) throw new Error("engine_get_screen is not registered")
  const list = async (value: number, page: { after?: string } = {}) => {
    const variables = [{ name: "orderId", operator: "equals", value: String(value) }]
    const list = { screen: "instances", scope: "all", processDefinitionId: VERSION, variables }
    const args = { ...list, ...page }
    return ((await callTool(config, registry, args)) as ScreenFormData).data as InstanceListData
  }
  const pages = (value: number) =>
    engine.requests.filter((request) => isPage(request) && valueOf(request) === value).length
  const reading = (value: number) => vi.waitFor(() => expect(pages(value)).toBe(1))
  return { list, pages, reading, release: (value: number) => gates.get(value)?.resolve() }
}

describe("a Camunda 7 list by variable conditions that waited for its turn", () => {
  it("stands 30 s from when its reading began, not from its call nor from its answer", async () => {
    const { list, pages, reading, release } = await engineHolding(1, 2)
    const before = list(1)
    await reading(1)
    const waited = list(2)

    at(20_000)
    release(1)
    await before
    await reading(2)
    at(25_000)
    release(2)
    await waited

    at(49_999)
    await list(2)
    expect(pages(2)).toBe(1)
    at(50_000)
    await list(2)
    expect(pages(2)).toBe(2)
  })

  it("is not kept once it read longer than 30 s, and answers the calls that wait for it", async () => {
    const { list, pages, reading, release } = await engineHolding(1)
    const first = list(1)
    await reading(1)
    at(31_000)
    const joined = list(1)
    release(1)
    expect(await joined).toEqual(await first)
    expect(pages(1)).toBe(1)

    await list(1)
    expect(pages(1)).toBe(2)
  })

  it("waits as a later page too, and names when its own reading began", async () => {
    const { list, pages, reading, release } = await engineHolding(1, 2)
    const first = list(1)
    await reading(1)
    const later = list(2, { after: "50" })
    // A page that waited for no turn is out by then.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(pages(2)).toBe(0)

    at(20_000)
    release(1)
    await first
    await reading(2)
    release(2)
    expect((await later).asOf).toBe(new Date(NOW + 20_000).toISOString())
  })
})
