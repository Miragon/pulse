import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import { ClusterStatus } from "../../src/status/cluster-status.js"
import { StatusReads } from "../../src/status/status-reads.js"
import {
  FakeCamundaRest,
  page,
  type SearchBody,
  searchOf,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { definition } from "../support/rows.js"
import { OPTIONS, THRESHOLDS } from "../support/status-rows.js"

const STATISTICS = "POST /process-definitions/statistics/process-instances"
const BY_VERSION = "POST /process-definitions/statistics/process-instances-by-version"

const EVERY_VERSION_DELETED = [
  definition("200", "pulse-order", 2, { state: "DELETED" }),
  definition("100", "pulse-order", 1, { state: "DELETED" }),
]

function definitionsFound(body: string) {
  const { filter = {} } = searchOf(body) as Partial<SearchBody>
  const named = filter.processDefinitionId
  return page(
    EVERY_VERSION_DELETED.filter(
      (row) =>
        (typeof named !== "string" || row.processDefinitionId === named) &&
        (filter.isLatestVersion !== true || row.version === 2),
    ),
  )
}

function statusOf(keys: readonly string[]) {
  const camunda = new FakeCamundaRest([
    TOPOLOGY,
    { route: "POST /process-definitions/search", answer: definitionsFound },
    { route: keys.length === 0 ? STATISTICS : BY_VERSION, answer: page([]) },
    { route: "POST /incidents/search", answer: page([]) },
  ])
  const runtime = C8Runtime.over(camunda, { wordsOf: () => ({ message: "failed" }) })
  return ClusterStatus.read(StatusReads.over(runtime), { keys, thresholds: THRESHOLDS }, OPTIONS)
}

const NO_STATUS = {
  status: null,
  findings: [],
  definitions: [],
  rootIncidentsTotal: null,
  tasks: null,
  unread: expect.arrayContaining(["rootIncidentsTotal", "tasks"]) as unknown,
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's status where every version it holds is deleted", () => {
  test("of the whole cluster, none: it lists no process to the client", async () => {
    await expect(statusOf([])).resolves.toMatchObject(NO_STATUS)
  })

  test("of named processes, none either, never a key not deployed", async () => {
    await expect(statusOf(["pulse-order", "pulse-label"])).resolves.toMatchObject(NO_STATUS)
  })
})
