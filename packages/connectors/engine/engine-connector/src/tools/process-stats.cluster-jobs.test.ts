/**
 * `engine_process_stats` on a Camunda 8 cluster counts its jobs without retries (#841, slice J5),
 * over the kit's world with its tenant world's instances (`FakeWorld.seedWithTenants`), whose label
 * jobs ran out of retries in every tenant: the counted versions' process in each tenant, one count
 * of its open jobs without retries a tenant, 0 without a read only where neither a tenant's row of
 * the list nor its versions show an instance with incident or an open incident, summed, a lower
 * bound where the cluster stopped counting; primary, as on
 * Camunda 7, so a failed count fails the call with the contract's failure; and each count on its
 * floor of 30 s per engine and process, which `engine_status` reads too.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  type JobFilter,
  type ProcessRuntime,
  RuntimeError,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { textOf } from "./test-support/cluster-counts.js"
import { statsServer } from "./test-support/cluster-stats.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T12:00:00.000Z") })
})

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const LABEL = { processDefinitionKey: "pulse-label", bucket: "day", from: "2026-10-21" }

/** The fake engine's counts of jobs, each filter it was asked, `answer` in place of its own. */
function countingJobs(
  asked: JobFilter[],
  answer?: (filter: JobFilter) => Promise<{ count: number; atLeast?: true }>,
) {
  return (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
    countJobs: (filter) => {
      asked.push(filter)
      return answer?.(filter) ?? engine.countJobs(filter)
    },
  })
}

/**
 * The world with the label's tenants showing no instance with incident and no open incident in
 * `quiet`: the engine screen's list of processes (`row`), the key's versions (`versions`), or both;
 * each count of jobs recorded in `asked`.
 */
function quietTenants(asked: JobFilter[], quiet: readonly ("row" | "versions")[]) {
  const calm = <T extends { withIncident: number; incidents: number }>(counted: T): T => ({
    ...counted,
    withIncident: 0,
    incidents: 0,
  })
  return (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
    ...countingJobs(asked)(engine),
    ...(quiet.includes("row")
      ? {
          listDefinitions: async () =>
            (await engine.listDefinitions()).map((process) =>
              process.latest.tenantId === null ? process : calm(process),
            ),
        }
      : {}),
    ...(quiet.includes("versions")
      ? {
          listVersions: async (process, tenant) =>
            (await engine.listVersions(process, tenant)).map((version): VersionSummary =>
              tenant === null ? version : calm(version),
            ),
        }
      : {}),
  })
}

/** Each filter as the cluster is asked: the process and its tenant, its jobs without retries. */
const failedOf = (tenantId: string | null) => ({
  bpmnProcessId: "pulse-label",
  tenantId,
  withoutRetries: true,
})

describe("engine_process_stats counts a cluster's jobs without retries", () => {
  it("in each tenant the key's versions span, one count a tenant, summed", async () => {
    const asked: JobFilter[] = []
    const { stats } = statsServer(runtime, { patch: countingJobs(asked) })

    const data = await stats(LABEL)

    expect(data.now).toMatchObject({ failedJobs: 4, withIncident: 4 })
    expect(data.now).not.toHaveProperty("failedJobsAtLeast")
    expect(data.unread).not.toContain("now.failedJobs")
    expect(asked).toHaveLength(3)
    expect(asked).toEqual(
      expect.arrayContaining([failedOf(null), failedOf("pulse-north"), failedOf("pulse-south")]),
    )
  })

  it("in the tenant named alone", async () => {
    const asked: JobFilter[] = []
    const { stats } = statsServer(runtime, { patch: countingJobs(asked) })

    const data = await stats({ ...LABEL, tenantId: "pulse-south" })

    expect(data.now).toMatchObject({ failedJobs: 2, withIncident: 2 })
    expect(asked).toEqual([failedOf("pulse-south")])
  })

  it("counts 0 without a read where neither a tenant's row nor its versions show an incident", async () => {
    const asked: JobFilter[] = []
    const { stats } = statsServer(runtime, { patch: quietTenants(asked, ["row", "versions"]) })

    const data = await stats(LABEL)

    expect(data.now).toMatchObject({ failedJobs: 1, incidents: 1, withIncident: 1 })
    expect(asked).toEqual([failedOf(null)])
  })

  it("reads a tenant whose row or versions alone show an incident, as the answer counts them", async () => {
    for (const lagging of ["row", "versions"] as const) {
      const asked: JobFilter[] = []
      const { stats } = statsServer(runtime, { patch: quietTenants(asked, [lagging]) })

      const data = await stats(LABEL)

      expect(data.now.failedJobs).toBe(4)
      expect(asked).toHaveLength(3)
    }
  })

  it("says a lower bound where the cluster stopped counting", async () => {
    const capped = (filter: JobFilter) =>
      Promise.resolve(
        filter.tenantId === "pulse-north"
          ? { count: 10_000, atLeast: true as const }
          : { count: 1 },
      )
    const { stats } = statsServer(runtime, { patch: countingJobs([], capped) })

    const data = await stats(LABEL)

    expect(data.now).toMatchObject({ failedJobs: 10_002, failedJobsAtLeast: true })
  })

  it("fails a count that fails with the contract's failure, never a 0 in its place", async () => {
    const failing = () => Promise.reject(new RuntimeError("unreachable", "The jobs count failed."))
    const { call } = statsServer(runtime, { patch: countingJobs([], failing) })

    const result = await call(LABEL)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^\[unreachable\] .*The jobs count failed\./)
  })
})
