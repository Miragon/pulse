import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { NOW } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"

/**
 * `engine_process_stats` on a Camunda 8 cluster of the owner's medium size (#767, slice B4), where
 * the cluster stops counting at 10,000: the request-count golden's `prod-1` (medium-c8-world.ts, 30
 * processes and payment's outage) through the real app under the goldens' fixed clock and in UTC.
 * Its numbers past that cap stay honest and equal what the other surfaces show (D2):
 * - process-28 over the last 14 days by day starts and ends more than 10,000 in the range, no day
 *   more than 10,000: each total is its days' sum, exact, never the cluster's lower bound.
 * - payment, whose latest version holds 13,175 open incidents: the answer's open incidents are
 *   those the web app's engine screen (`engine_get_screen`) and `engine_status` show of it, a lower
 *   bound past 10,000 marked `incidentsAtLeast`, never the versions' searches summed; its jobs
 *   without retries, the outage's charges, are those `engine_status` and the cockpit's overview
 *   show, a lower bound past 10,000 marked `failedJobsAtLeast` (#841 J5).
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"
const cluster = new MediumCluster({ keys: 30, outage: true })

let c8: FakeC8Cluster
let server: BootedServer
const sent: ClusterOperation[] = []

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  c8 = await startC8Cluster(clusterAnswer(cluster, ENGINE, sent))
  server = await bootServer({
    env: {
      ENGINE_BASE_URL: undefined,
      ENGINES_JSON: JSON.stringify({ profiles: { [ENGINE]: c8.profile(SECRET) } }),
      [SECRET]: "secret-of-prod-1",
      TZ: "UTC",
    },
  })
})

afterAll(async () => {
  await server?.close()
  await c8?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

type Count = number | { readonly atLeast: number }

interface Stats {
  readonly now: { readonly incidents: number; readonly incidentsAtLeast?: true }
  readonly totals: { readonly started: Count; readonly ended: Count }
  readonly buckets: readonly { readonly started: Count; readonly ended: Count }[]
}

/** What the open incidents of a process read on a surface. */
interface Incidents {
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

/** What the jobs without retries of a process read on a surface. */
interface Failed {
  readonly key?: string
  readonly failedJobs: number | null
  readonly failedJobsAtLeast?: true
}

/** payment's jobs without retries as `rows` give them. */
function failedOf(rows: readonly Failed[]) {
  const row = rows.find(({ key }) => key === "payment")
  return { failedJobs: row?.failedJobs, failedJobsAtLeast: row?.failedJobsAtLeast }
}

/** The JSON `tool` answers with `args`; a failed call fails the test. */
async function read<T>(tool: string, args: Record<string, unknown>): Promise<T> {
  const result = await server.client.callTool({ name: tool, arguments: args })
  const [content] = result.content as { readonly text: string }[]
  expect(result.isError, `${tool} failed: ${content?.text}`).not.toBe(true)
  expect(sent.filter(({ status }) => status >= 400)).toEqual([])
  return JSON.parse(content?.text ?? "null") as T
}

/** A process's open incidents as `rows` give them, by its key. */
function incidentsOf(rows: readonly (Incidents & Record<string, unknown>)[], key: string) {
  const row = rows.find((candidate) => (candidate.bpmnProcessId ?? candidate.key) === key)
  return { incidents: row?.incidents, incidentsAtLeast: row?.incidentsAtLeast }
}

describe("engine_process_stats on a medium cluster, past its count of 10,000", () => {
  it("gives a range's total as its days' sum where no day stops counting", async () => {
    const stats = await read<Stats>("engine_process_stats", {
      processDefinitionKey: "process-28",
      bucket: "day",
    })

    for (const series of ["started", "ended"] as const) {
      const days = stats.buckets.map((bucket) => bucket[series])
      expect(days.every((day) => typeof day === "number")).toBe(true)
      const sum = (days as number[]).reduce((total, day) => total + day, 0)
      expect(sum).toBeGreaterThan(10_000)
      expect(stats.totals[series]).toBe(sum)
    }
  })

  it("gives payment's open incidents as the engine screen and engine_status show them", async () => {
    const [stats, screen, status] = await Promise.all([
      read<Stats>("engine_process_stats", { processDefinitionKey: "payment", bucket: "hour" }),
      read<{ data: { processes: Incidents[] } }>("engine_get_screen", { screen: "engine" }),
      read<{ definitions: Incidents[] }>("engine_status", {}),
    ])

    const shown = { incidents: 10_000, incidentsAtLeast: true }
    expect(stats.now).toMatchObject(shown)
    expect(incidentsOf(screen.data.processes as never, "payment")).toStrictEqual(shown)
    expect(incidentsOf(status.definitions as never, "payment")).toStrictEqual(shown)
  })

  it("gives payment's jobs without retries as engine_status and the overview show them", async () => {
    const [stats, status, overview] = await Promise.all([
      read<{ now: Failed }>("engine_process_stats", {
        processDefinitionKey: "payment",
        bucket: "day",
      }),
      read<{ definitions: Failed[] }>("engine_status", {}),
      read<{ definitions: Failed[] }>("engine_cockpit_overview_data", {}),
    ])

    const shown = { failedJobs: 10_000, failedJobsAtLeast: true }
    expect(stats.now).toMatchObject(shown)
    expect(failedOf(status.definitions)).toStrictEqual(shown)
    expect(failedOf(overview.definitions)).toStrictEqual(shown)
  })
})
