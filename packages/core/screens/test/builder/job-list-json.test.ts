import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  JobId,
  PageCursor,
  TenantId,
  type JobSummary,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { JobList, ScreenJson } from "../../src/builder/index.js"
import { Processes } from "./support/processes.js"

const JOB: JobSummary = {
  id: JobId("job-1"),
  instanceId: InstanceId("i-1"),
  definition: Processes.definition(2, "Order"),
  elementId: ElementId("Charge"),
  retriesLeft: 0,
  message: "Payment refused",
  createdAt: IsoTimestamp("2026-11-19T08:30:00.000Z"),
}

function json(
  items: readonly JobSummary[],
  changes: Partial<Parameters<typeof JobList.of>[0]> = {},
) {
  return ScreenJson.jobList(
    JobList.of({
      engine: "prod-a",
      asOf: Processes.AS_OF,
      scope: {},
      segment: "all",
      page: { items },
      counts: { all: { count: 3 }, withoutRetries: { count: 1 } },
      ...changes,
    }),
  )
}

describe("the job list's JSON form", () => {
  test("holds the whole engine's list in its order of keys, both counts and each row", () => {
    const data = json([JOB])

    expect(Object.keys(data)).toStrictEqual([
      "engine",
      "asOf",
      "scope",
      "segment",
      "counts",
      "rows",
      "next",
    ])
    expect(data).toStrictEqual({
      engine: "prod-a",
      asOf: "2026-11-19T09:00:00.000Z",
      scope: {},
      segment: "all",
      counts: { all: 3, withoutRetries: 1 },
      rows: [
        {
          id: "job-1",
          instanceId: "i-1",
          definition: { id: "order:2", bpmnProcessId: "order", version: 2, name: "Order" },
          elementId: "Charge",
          retriesLeft: 0,
          message: "Payment refused",
          createdAt: "2026-11-19T08:30:00.000Z",
        },
      ],
      next: null,
    })
  })

  test("names its scope as the contract's filter does: a process in a tenant or in none, a version, an instance, an element", () => {
    const process = { bpmnProcessId: BpmnProcessId("order") }

    expect(json([], { scope: { ...process, tenantId: TenantId("eu") } }).scope).toStrictEqual({
      bpmnProcessId: "order",
      tenantId: "eu",
    })
    expect(json([], { scope: { ...process, tenantId: null } }).scope).toStrictEqual({
      bpmnProcessId: "order",
      tenantId: null,
    })
    expect(json([], { scope: process }).scope).toStrictEqual({ bpmnProcessId: "order" })
    const narrow = {
      definitionId: DefinitionId("order:2"),
      instanceId: InstanceId("i-1"),
      elementId: ElementId("Charge"),
    }
    expect(json([], { scope: narrow }).scope).toStrictEqual({
      definitionId: "order:2",
      instanceId: "i-1",
      elementId: "Charge",
    })
  })

  test("names the listed segment, each count the engine stopped at, a later page's cursor and a part", () => {
    const data = json([], {
      segment: "withoutRetries",
      counts: { all: { count: 10_000, atLeast: true }, withoutRetries: { count: 12 } },
      page: { items: [], next: PageCursor("50:abc"), part: true },
    })

    expect(Object.keys(data).slice(-2)).toStrictEqual(["next", "part"])
    expect(data).toMatchObject({
      segment: "withoutRetries",
      counts: { all: 10_000, withoutRetries: 12, atLeast: ["all"] },
      next: "50:abc",
      part: true,
    })
    const both = json([], {
      counts: {
        all: { count: 10_000, atLeast: true },
        withoutRetries: { count: 10_000, atLeast: true },
      },
    })
    expect(both.counts.atLeast).toStrictEqual(["all", "withoutRetries"])
  })

  test("leaves out what a job does not name: a Camunda 7 job outside any instance has its id and retries alone", () => {
    const outside: JobSummary = { id: JobId("batch-seed"), retriesLeft: 3 }
    const tenant = { ...JOB, definition: { ...JOB.definition!, tenantId: TenantId("eu") } }

    const data = json([outside, tenant])

    expect(data.rows[0]).toStrictEqual({ id: "batch-seed", retriesLeft: 3 })
    expect(data.rows[1]?.definition).toMatchObject({ tenantId: "eu" })
  })

  test("survives JSON as it is", () => {
    const data = json([JOB, { id: JobId("job-2"), retriesLeft: 2 }], {
      scope: { bpmnProcessId: BpmnProcessId("order"), tenantId: null },
    })

    expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
  })
})
