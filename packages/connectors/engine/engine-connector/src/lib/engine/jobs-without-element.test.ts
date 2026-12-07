/**
 * The open jobs without retries of a process in its tenant or of a version that name no element
 * (#841 J6, decision 5): on a cluster one count of c8-core's runtime by `elementId: null`
 * (`elementId $exists: false` on the wire, its request shape c8-core's job-filters test holds), its
 * lower bound kept; through any other runtime of the engine contract, the rows of its search of
 * the filter's jobs that name none, walked page by page.
 */

import { describe, expect, it, vi } from "vitest"
import { C8Runtime } from "@miragon/pulse-c8-core"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  JobId,
  type JobSummary,
  type Page,
  PageCursor,
  type PageRequest,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { countJobsWithoutElement } from "./jobs-without-element.js"

const VERSION = { definitionId: DefinitionId("2251799813685249"), withoutRetries: true } as const
const PROCESS = {
  bpmnProcessId: BpmnProcessId("pulse-order"),
  tenantId: null,
  withoutRetries: true,
} as const

describe("the jobs without retries of a version that name no element", () => {
  it("are one count of a cluster's runtime by no element, a lower bound kept", async () => {
    const countJobs = vi.fn(() => Promise.resolve({ count: 10_000, atLeast: true as const }))
    const cluster = Object.assign(Object.create(C8Runtime.prototype) as C8Runtime, { countJobs })

    const counted = await countJobsWithoutElement(cluster, PROCESS)

    expect(counted).toEqual({ count: 10_000, atLeast: true })
    expect(countJobs).toHaveBeenCalledWith({ ...PROCESS, elementId: null })
  })

  it("are the rows that name none on every page of another runtime's search", async () => {
    const job = (id: string, elementId?: string): JobSummary => ({
      id: JobId(id),
      retriesLeft: 0,
      ...(elementId === undefined ? {} : { elementId: ElementId(elementId) }),
    })
    const pages: Record<string, Page<JobSummary>> = {
      first: { items: [job("1", "charge"), job("2")], next: PageCursor("second") },
      second: { items: [job("3"), job("4", "charge")] },
    }
    const searchJobs = vi.fn((_filter: unknown, { after }: PageRequest) =>
      Promise.resolve(pages[after ?? "first"] ?? { items: [] }),
    )
    const runtime = new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), { searchJobs })

    const counted = await countJobsWithoutElement(runtime, VERSION)

    expect(counted).toEqual({ count: 2 })
    expect(searchJobs.mock.calls.map(([filter, page]) => [filter, page])).toEqual([
      [VERSION, { limit: 1000 }],
      [VERSION, { limit: 1000, after: "second" }],
    ])
  })
})
