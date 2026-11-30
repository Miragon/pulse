import { RuntimeError, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import {
  clientWith,
  FakeCamundaRest,
  page,
  pagedByCursor,
  searchOf,
  TOPOLOGY,
  type RestRoute,
} from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const MOST_ROWS = 10_000
const STATISTICS = "POST /process-definitions/statistics/process-instances"
const BY_VERSION = "POST /process-definitions/statistics/process-instances-by-version"

const statisticsRow = (index: number) => ({
  processDefinitionId: `p${String(index)}`,
  processDefinitionKey: String(index + 1),
  activeInstancesWithoutIncidentCount: 1,
  activeInstancesWithIncidentCount: 0,
})

function fullPages(route: string, totalItems: number, hasMoreTotalItems = false): RestRoute {
  return {
    route,
    answer: (body: string) => {
      const from = searchOf(body).page.from ?? 0
      const items = Array.from({ length: 500 }, (_, index) => statisticsRow(from + index))
      return page(items, { totalItems, hasMoreTotalItems })
    },
  }
}

function definitionsOf(count: number): RestRoute {
  const rows = Array.from({ length: count }, (_, index) =>
    definition(String(index + 1), `p${String(index)}`, 1),
  )
  return { route: "POST /process-definitions/search", answer: pagedByCursor(rows) }
}

const pagesOf = (camunda: FakeCamundaRest, route: string) =>
  camunda.bodiesOf(route).map((body) => (body as { page: unknown }).page)

describe("a walk over the cluster's rows", () => {
  test("reads 10,000 statistics rows whole where the total says no more, in 20 offset pages", async () => {
    const { camunda, client } = clientWith([fullPages(STATISTICS, MOST_ROWS)])

    expect(await client.processStatistics()).toHaveLength(MOST_ROWS)
    const pages = pagesOf(camunda, STATISTICS)
    expect(pages).toHaveLength(20)
    expect(pages.at(-1)).toEqual({ from: 9_500, limit: 500 })
  })

  test.each([
    ["a total above them", MOST_ROWS + 1, false],
    ["a total the cluster stopped counting at", MOST_ROWS, true],
  ])(
    "fails past 10,000 statistics rows on %s, in words, sending no page past them",
    async (_, totalItems, hasMoreTotalItems) => {
      const { camunda, client } = clientWith([fullPages(STATISTICS, totalItems, hasMoreTotalItems)])

      await expect(client.processStatistics()).rejects.toThrow(
        "The cluster holds more than 10,000 processes with running instances, more than Pulse reads at once.",
      )
      expect(pagesOf(camunda, STATISTICS)).toHaveLength(20)
    },
  )

  test("fails past 10,000 version statistics rows, naming the process", async () => {
    const { client } = clientWith([fullPages(BY_VERSION, MOST_ROWS + 1)])

    await expect(client.versionStatistics("order")).rejects.toThrow(
      "The cluster holds more than 10,000 versions of the process order with running instances, more than Pulse reads at once.",
    )
  })

  test("reads 10,000 latest versions whole by the cursor, and fails past them in words", async () => {
    const whole = clientWith([definitionsOf(MOST_ROWS)])
    const past = clientWith([definitionsOf(MOST_ROWS + 1)])

    expect(await whole.client.latestDefinitions()).toHaveLength(MOST_ROWS)
    await expect(past.client.latestDefinitions()).rejects.toThrow(
      "The cluster holds more than 10,000 processes, more than Pulse reads at once.",
    )
    expect(past.camunda.bodiesOf("POST /process-definitions/search")).toHaveLength(20)
  })

  test.each([
    [
      "versions of the process order",
      (client: ReturnType<typeof clientWith>["client"]) => client.versionsOf("order"),
    ],
    [
      "versions of the process order tagged v2",
      (client: ReturnType<typeof clientWith>["client"]) => client.versionsTagged("order", "v2"),
    ],
    [
      "latest versions of the processes a diagram calls",
      (client: ReturnType<typeof clientWith>["client"]) => client.latestOf(["order"]),
    ],
    [
      "versions of the processes whose latest version was deleted",
      (client: ReturnType<typeof clientWith>["client"]) => client.versionsOfEach(["order"]),
    ],
  ])("fails past 10,000 %s, in words", async (what, read) => {
    const { client } = clientWith([definitionsOf(MOST_ROWS + 1)])

    await expect(read(client)).rejects.toThrow(
      `The cluster holds more than 10,000 ${what}, more than Pulse reads at once.`,
    )
  })

  test("fails the processes of the runtime as an unexpected response in the surface's words", async () => {
    const camunda = new FakeCamundaRest([
      TOPOLOGY,
      { route: "POST /process-definitions/search", answer: page([]) },
      fullPages(STATISTICS, MOST_ROWS + 1),
    ])
    const runtime: ProcessRuntime = C8Runtime.over(camunda, {
      wordsOf: (error, kind) => ({ message: `${kind}: ${String(error)}` }),
    })

    const failure = await runtime.listDefinitions().catch((error: unknown) => error)

    expect(RuntimeError.is(failure) && failure.failure).toBe("unexpectedResponse")
    expect(failure).toMatchObject({
      message:
        "unexpectedResponse: PastTheCapError: The cluster holds more than 10,000 processes with running instances, more than Pulse reads at once.",
    })
  })
})
