/**
 * `pulse status` on a cluster over the cluster's port: the view of c8-core's status with the
 * cluster's address, the incident groups `--max-groups` shows, `--fail-on` on a status and on none
 * (decision 18 of #841: no status fails closed), and `--dry-run`, which asks the port for the
 * requests it would send and reads nothing.
 */

import * as core from "@miragon/pulse-c7-core"
import { describe, expect, it } from "vitest"
import { clusterPortOf, groupOf, WORLD_STATUS } from "../../test/support/cluster-status.js"
import { clusterCheckFailure, clusterStatus, FOLLOWING_READS } from "./cluster-status.js"

const OPTIONS = {
  keys: [],
  dryRun: false,
  engine: { url: "https://demo:s3cret@cluster.example.com/v2", showSecrets: false },
}

describe("pulse status on a cluster", () => {
  it("prints the cluster's status with its address masked, judged by Camunda 7's thresholds", async () => {
    const { port, asked } = clusterPortOf()

    const result = await clusterStatus(port, OPTIONS)

    expect(result).toEqual({
      kind: "view",
      view: {
        ...WORLD_STATUS,
        engine: {
          url: "https://demo:***@cluster.example.com/v2",
          version: "8.10.9",
          latencyMs: 12,
        },
      },
    })
    expect(asked).toEqual([
      {
        keys: [],
        thresholds: core.DEFAULT_VERDICT_THRESHOLDS,
        criticalRule: core.criticalIncidentsRule,
        maxGroups: 10,
      },
    ])
  })

  it("shows the address whole with --show-secrets and asks for the named processes", async () => {
    const { port, asked } = clusterPortOf()
    const engine = { ...OPTIONS.engine, showSecrets: true }

    const result = await clusterStatus(port, { ...OPTIONS, keys: ["pulse-order"], engine })

    expect(result.kind === "view" && result.view.engine.url).toBe(OPTIONS.engine.url)
    expect(asked.map(({ keys }) => keys)).toEqual([["pulse-order"]])
  })

  it("shows the first --max-groups incident groups and names the cut after the status's own", async () => {
    const incidents = [1, 2, 3].map((n) => groupOf(n))
    const truncated = ["incidents: 1000 of at least 1200 loaded"]
    const { port, asked } = clusterPortOf({ ...WORLD_STATUS, incidents, truncated })

    const result = await clusterStatus(port, { ...OPTIONS, maxGroups: 2 })

    expect(asked[0]?.maxGroups).toBe(2)
    expect(result.kind === "view" && result.view.incidents).toEqual(incidents.slice(0, 2))
    expect(result.kind === "view" && result.view.truncated).toEqual([
      ...truncated,
      "incident groups: 2 of 3 shown",
    ])
  })

  it("names no cut where every group is shown", async () => {
    const { port } = clusterPortOf()

    const result = await clusterStatus(port, { ...OPTIONS, maxGroups: 2 })

    expect(result.kind === "view" && result.view).not.toHaveProperty("truncated")
  })

  it("fails with CHECK_FAILED after its view where the status reaches --fail-on", async () => {
    const { port } = clusterPortOf()

    const result = await clusterStatus(port, { ...OPTIONS, failOn: "warning" })

    expect(result.kind === "view" && result.failure).toMatchObject({
      code: "CHECK_FAILED",
      message: "Engine status is warning (1 finding)",
      details: { hint: "The findings say what is wrong." },
    })
    const critical = await clusterStatus(port, { ...OPTIONS, failOn: "critical" })
    expect(critical).not.toHaveProperty("failure")
  })

  it.each(["warning", "critical"] as const)(
    "fails closed with --fail-on %s where the cluster lists no process, so there is no status",
    (failOn) => {
      const failure = clusterCheckFailure({ status: null, findings: [] }, failOn)

      expect(failure).toMatchObject({
        code: "CHECK_FAILED",
        message: `The cluster lists no process to this client, so it has no status to check against --fail-on ${failOn}`,
        details: { data: { status: null, findings: [] } },
      })
      expect(failure?.details.hint).toContain("READ_PROCESS_DEFINITION")
    },
  )

  it("passes without --fail-on, a status or none", () => {
    expect(clusterCheckFailure({ status: null, findings: [] }, undefined)).toBeUndefined()
    expect(clusterCheckFailure({ status: "critical", findings: [] }, undefined)).toBeUndefined()
  })

  it("asks the port for the requests it would send with --dry-run and names what follows", async () => {
    const { port, asked } = clusterPortOf()

    const result = await clusterStatus(port, { ...OPTIONS, keys: ["pulse-order"], dryRun: true })

    expect(result).toEqual({
      kind: "dry-run",
      requests: [port.versionRequest],
      notes: [FOLLOWING_READS],
    })
    expect(asked.map(({ keys }) => keys)).toEqual([["pulse-order"]])
  })
})
