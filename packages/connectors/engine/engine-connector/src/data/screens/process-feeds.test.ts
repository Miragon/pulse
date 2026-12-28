import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { HttpFailure } from "@miragon/pulse-http"
import { ENGINE_SCREEN_INSTANCES_DATA, ENGINE_SCREEN_PROCESS_DATA } from "../../tool-names.js"
import { SCREEN_FEEDS } from "../screen-feeds.js"
import { deferred, missing, refused } from "../../lib/engine/floor.test-support.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import {
  buildEngineInstanceListData,
  buildInstanceListData,
  buildProcessInstanceListData,
} from "./instance-list-data.js"
import { buildProcessScreenData } from "./process-screen-data.js"
import { buildVariableNamesData } from "./variable-names-data.js"

/**
 * The process screen's feeds over a runtime a test hands in: a process without a version, the two
 * times of its versions' read, a screen whose caller left while another call waits on it or that
 * misses a part, the condition kinds an engine refuses, the first and the later pages of the three
 * instance lists, a version's variable names and what the instance list's input takes of a
 * condition. The numbers over each dialect's recorded answers are those of
 * process-screen-data.numbers.test.ts.
 */

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../../lib/engine/engine-runtime.js", () => ({
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  vi.useRealTimers()
  runtime.current = {}
})

/** An engine of another dialect, its own backend the floor keeps its answers under. */
const engineOf = (engineId: string): RuntimeEngine =>
  ({ engineId, dialect: "c8", backend: {} }) as unknown as RuntimeEngine

describe("the process screen feed", () => {
  it("refuses a process the engine has no version of, by a code no retry changes", async () => {
    runtime.current = {
      listVersions: vi.fn().mockResolvedValue([]),
      listDefinitions: vi.fn().mockResolvedValue([]),
    }

    await expect(buildProcessScreenData(engineOf("c8"), { process: "nope" })).rejects.toMatchObject(
      {
        code: "UNKNOWN_PROCESS",
        message: 'Process "nope" has no version on engine "c8".',
      },
    )
  })
})

describe("the process screen's shared read", () => {
  const DIAGRAM =
    '<definitions><process id="order"><callActivity id="ship"/></process></definitions>'
  const definition = { id: "order:1", bpmnProcessId: "order", tenantId: null, version: 1 }
  const CANCELLED = new HttpFailure("cancelled", {
    method: "GET",
    target: "https://c8.example/v2",
    mayHaveApplied: false,
  })

  /** A caller's reads of the process's one version, with `part` over them. */
  const readsWith = (part: object) =>
    ({
      listVersions: () => Promise.resolve([{ definition, running: 1, withIncident: 0 }]),
      getDiagramXml: () => Promise.resolve(DIAGRAM),
      getElementStatistics: () => Promise.resolve([]),
      getCalledProcesses: () => Promise.resolve([]),
      ...part,
    }) as unknown as ProcessRuntime

  it("names when its versions' read began, and when it answered", async () => {
    const [began, answered] = ["2026-12-01T09:00:00.000Z", "2026-12-01T09:00:00.400Z"]
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(began) })
    runtime.current = readsWith({
      listVersions: () => {
        vi.setSystemTime(new Date(answered))
        return Promise.resolve([{ definition, running: 1, withIncident: 0 }])
      },
    })
    const feed = SCREEN_FEEDS.find(({ name }) => name === ENGINE_SCREEN_PROCESS_DATA)
    const read = feed?.read({ process: "order", tenantId: "north" }, engineOf("c8"), {
      healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    })
    expect(await read).toMatchObject({ asOf: began, versionsAnsweredAt: answered })
  })

  it.each(["getElementStatistics", "getCalledProcesses"])(
    "fails with its caller's cancellation at %s, and one that joined it reads every part itself",
    async (read) => {
      const engine = engineOf("c8")
      const screenOver = (part: object) => {
        runtime.current = readsWith(part)
        return buildProcessScreenData(engine, { process: "order" })
      }
      let leave = () => {}
      const asked = vi.fn(
        () =>
          new Promise((_, reject) => {
            leave = () => {
              reject(CANCELLED)
            }
          }),
      )
      const gone = screenOver({ [read]: asked })
      await vi.waitFor(() => {
        expect(asked).toHaveBeenCalled()
      })
      const joined = screenOver({})
      leave()

      await expect(gone).rejects.toBe(CANCELLED)
      expect((await joined).unread).toEqual([])
    },
  )

  it.each<[string, string, object]>([
    ["a diagram the engine has none of", "diagram", { getDiagramXml: async () => undefined }],
    ["statistics of a version gone since", "statistics", { getElementStatistics: missing }],
    [
      "called processes it failed to read",
      "calledProcesses",
      { getCalledProcesses: () => refused(500) },
    ],
  ])("is kept for no one without %s", async (_what, part, gap) => {
    const listVersions = vi.fn().mockResolvedValue([{ definition, running: 1, withIncident: 0 }])
    const engine = engineOf("c8")
    const read = () => buildProcessScreenData(engine, { process: "order" })
    runtime.current = readsWith({ ...gap, listVersions })
    expect((await read()).unread).toEqual([part])

    await read()
    expect(listVersions).toHaveBeenCalledTimes(2)
  })
})

describe("the instance list feed", () => {
  const refusing = (): Partial<ProcessRuntime> => ({
    refusedVariableConditions: () => ["ordering", "date"],
    searchInstances: vi.fn(),
    countInstances: vi.fn(),
  })

  it("refuses a condition of a kind the engine refuses before it reads anything", async () => {
    const reads = refusing()
    runtime.current = reads
    const engine = engineOf("c8")
    const request = { definitionId: "d1", scope: "running" } as const

    await expect(
      buildInstanceListData(engine, {
        ...request,
        variables: [{ name: "amount", operator: "greaterThan", value: "100" }],
      }),
    ).rejects.toThrow(
      'can\'t compare a variable by greater or less than, so the condition on "amount"',
    )
    await expect(
      buildInstanceListData(engine, {
        ...request,
        variables: [{ name: "dueAt", operator: "equals", value: "2026-03-15T10:00Z", as: "date" }],
      }),
    ).rejects.toThrow(/by a date/)
    await expect(
      buildInstanceListData(engine, {
        ...request,
        variables: [{ name: "amount", operator: "lessThan", value: "1" }],
      }),
    ).rejects.toMatchObject({ code: "REFUSED_CONDITION" })
    expect(reads.searchInstances).not.toHaveBeenCalled()
    expect(reads.countInstances).not.toHaveBeenCalled()
  })

  it("reads a pattern, an equality and an ordering where the engine refuses none", async () => {
    const searchInstances = vi.fn().mockResolvedValue({ items: [] })
    const countInstances = vi.fn().mockResolvedValue({ count: 0 })
    runtime.current = { searchInstances, countInstances }

    const list = await buildInstanceListData(engineOf("c7"), {
      definitionId: "d1",
      scope: "running",
      element: "Task_A",
      businessKey: "ORD-1",
      variables: [
        { name: "route", operator: "like", value: "rev*" },
        { name: "amount", operator: "lessThan", value: "100" },
        { name: "ok", operator: "equals", value: "true" },
      ],
    })

    expect(list).toMatchObject({
      definitionId: "d1",
      rows: [],
      next: null,
      refusedVariableConditions: [],
    })
    expect(searchInstances).toHaveBeenCalledWith(
      expect.objectContaining({ activeElementId: "Task_A", businessKey: "ORD-1" }),
      { limit: 50 },
    )
  })

  it("reads a later page by its cursor, without the counts", async () => {
    const searchInstances = vi.fn().mockResolvedValue({ items: [] })
    const countInstances = vi.fn()
    runtime.current = { searchInstances, countInstances }

    const list = await buildInstanceListData(engineOf("c7"), {
      definitionId: "d1",
      scope: "all",
      variables: [],
      after: "cursor-1",
    })

    expect(list.counts).toBeNull()
    expect(searchInstances).toHaveBeenCalledWith(expect.anything(), {
      limit: 50,
      after: "cursor-1",
    })
    expect(countInstances).not.toHaveBeenCalled()
  })

  type AsksPage = (engine: RuntimeEngine, after?: string) => Promise<unknown>
  const ORDER = { process: "order", tenantId: "north", scope: "all" } as const

  it.each<[string, AsksPage]>([
    [
      "a version's list",
      (engine, after) => buildInstanceListData(engine, { definitionId: "d3", scope: "all", after }),
    ],
    [
      "the whole engine's",
      (engine, after) => buildEngineInstanceListData(engine, { scope: "all", after }),
    ],
    ["a process's", (engine, after) => buildProcessInstanceListData(engine, { ...ORDER, after })],
  ])(
    "keeps the first page of %s for the floor's 30 s, never a later one, whose cursor is its first page's",
    async (_what, read) => {
      const searchInstances = vi.fn().mockResolvedValue({ items: [], next: "50" })
      const countInstances = vi.fn().mockResolvedValue({ count: 0 })
      const listVersions = vi.fn().mockResolvedValue([{}])
      runtime.current = { searchInstances, countInstances, listVersions }
      const engine = engineOf("c7")

      await read(engine)
      await read(engine)
      expect(searchInstances).toHaveBeenCalledTimes(1)

      await read(engine, "50")
      await read(engine, "50")
      expect(searchInstances).toHaveBeenCalledTimes(3)
    },
  )

  it("reads two lists by variable conditions on a cluster at once: only Camunda 7's wait their turn", async () => {
    const page = deferred<{ items: [] }>()
    const searchInstances = vi.fn(() => page.promise)
    runtime.current = { searchInstances, countInstances: async () => ({ count: 0 }) }
    const engine = engineOf("c8")
    const lists = ["red", "blue"].map((value) =>
      buildInstanceListData(engine, {
        definitionId: "d1",
        scope: "all",
        variables: [{ name: "route", operator: "equals", value }],
      }),
    )

    await vi.waitFor(() => {
      expect(searchInstances).toHaveBeenCalledTimes(2)
    })
    page.resolve({ items: [] })
    await Promise.all(lists)
  })
})

describe("the variable names feed", () => {
  it("names the variables of a version and the kinds of condition the engine refuses", async () => {
    runtime.current = {
      listVariableNames: vi.fn().mockResolvedValue(["amount", "route"]),
      refusedVariableConditions: () => ["ordering", "date"],
    }

    expect(await buildVariableNamesData(engineOf("c8"), "d1")).toEqual({
      definitionId: "d1",
      names: ["amount", "route"],
      refused: ["ordering", "date"],
    })
  })

  it("refuses no kind on an engine that names none, and keeps the names for the floor's 30 s", async () => {
    const listVariableNames = vi.fn().mockResolvedValue(["total"])
    runtime.current = { listVariableNames }
    const engine = engineOf("c7")

    expect(await buildVariableNamesData(engine, "d2")).toEqual({
      definitionId: "d2",
      names: ["total"],
      refused: [],
    })
    await buildVariableNamesData(engine, "d2")
    expect(listVariableNames).toHaveBeenCalledTimes(1)
  })
})

describe("the instance list feed's input", () => {
  const shape = SCREEN_FEEDS.find(({ name }) => name === ENGINE_SCREEN_INSTANCES_DATA)?.shape ?? {}
  const parse = (variables: unknown) =>
    z.strictObject(shape).safeParse({ definitionId: "d1", scope: "running", variables }).success

  it("takes a value as the type it compares as reads it: a number, a boolean, a date with its offset", () => {
    expect(parse([{ name: "a", operator: "greaterThan", value: "9.5" }])).toBe(true)
    expect(parse([{ name: "a", operator: "equals", value: "true", as: "boolean" }])).toBe(true)
    expect(
      parse([{ name: "a", operator: "lessThan", value: "2026-03-15T10:00+01:00", as: "date" }]),
    ).toBe(true)
    expect(
      parse([{ name: "a", operator: "equals", value: "2026-03-15T10:00:00.123Z", as: "date" }]),
    ).toBe(true)
    expect(parse([{ name: "a", operator: "like", value: "ORD-*", as: "number" }])).toBe(true)
    expect(parse([{ name: "a", operator: "equals", value: "anything", as: "text" }])).toBe(true)
  })

  it("refuses a value the type it compares as cannot read, a date without its offset among them", () => {
    expect(parse([{ name: "a", operator: "greaterThan", value: "much" }])).toBe(false)
    expect(parse([{ name: "a", operator: "equals", value: "yes", as: "boolean" }])).toBe(false)
    expect(parse([{ name: "a", operator: "equals", value: "2026-03-15T10:00", as: "date" }])).toBe(
      false,
    )
  })

  it("refuses a key a condition does not take, and more than five conditions", () => {
    expect(parse([{ name: "a", operator: "equals", value: "1", extra: true }])).toBe(false)
    expect(
      parse(Array.from({ length: 6 }, () => ({ name: "a", operator: "equals", value: "1" }))),
    ).toBe(false)
  })
})
