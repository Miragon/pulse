/**
 * `pulse status` on a Camunda 8 cluster through `run()`, on the in-process cluster (the cluster
 * world of the error-path goldens, which lists no process): the status of no process with its
 * reads, `--fail-on` failing closed there (exit 9 after the view), the options a cluster cannot
 * take refused before anything is sent, `--dry-run` with the token request of client credentials
 * and the reads that follow, a read-only profile, and the BPMN process ids it names.
 */

import { describe, expect, it } from "vitest"
import { CLIENT_ENV, clientCluster, tokenReply } from "../../../test/support/client-credentials.js"
import { CLUSTER_URL, fakeCluster } from "../../../test/support/fake-cluster.js"
import { execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { FOLLOWING_READS } from "../../workflow/cluster-status.js"
import { run } from "../run.js"

const C8 = ["--flavor", "camunda8"]

async function status(args: readonly string[], env: Record<string, string> = {}) {
  const cluster = fakeCluster()
  const runtime = fakeRuntime({ fetch: cluster.fetch, env })
  const outcome = await execute(run, ["status", ...C8, ...args], runtime)
  const targets = cluster.requests.map(({ method, target }) => `${method} ${target}`)
  return { ...outcome, targets, requests: cluster.requests }
}

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

describe("pulse status on a cluster", () => {
  it("prints no status where the cluster lists no process, every count it could not read null", async () => {
    const result = await status([])

    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(JSON.parse(result.stdout)).toMatchObject({
      engine: { url: CLUSTER_URL, version: "8.9.28" },
      status: null,
      rootIncidentsTotal: null,
      tasks: null,
      unread: expect.arrayContaining(["rootIncidentsTotal", "tasks"]) as unknown,
    })
    expect(result.targets).toEqual([
      "GET /v2/topology",
      "POST /v2/process-definitions/search",
      "POST /v2/process-definitions/statistics/process-instances",
      "POST /v2/incidents/search",
    ])
  })

  it("fails closed with --fail-on where there is no status: CHECK_FAILED, exit 9, after its view", async () => {
    const result = await status(["--fail-on", "warning"])

    expect(result.code).toBe(9)
    expect(JSON.parse(result.stdout)).toMatchObject({ status: null })
    expect(errorOf(result.stderr)).toMatchObject({
      code: "CHECK_FAILED",
      exitCode: 9,
      message:
        "The cluster lists no process to this client, so it has no status to check against --fail-on warning",
    })
  })

  it("names BPMN process ids with --process-definition-key, each scanned alone", async () => {
    const result = await status(["--process-definition-key", "pulse-order,pulse-label"])

    expect(result.code).toBe(0)
    const scans = result.requests.filter(({ target }) => target === "/v2/incidents/search")
    expect(scans.map(({ body }) => JSON.parse(body ?? "{}") as unknown)).toMatchObject([
      { filter: { processDefinitionId: "pulse-order" } },
      { filter: { processDefinitionId: "pulse-label" } },
    ])
  })

  it.each([
    [["--stale-after", "5m"], "--stale-after reads no Camunda 8 cluster"],
    [["--max-groups", "0"], '--max-groups expects an integer between 1 and 100, got "0"'],
    [["--fail-on", "ok"], '--fail-on expects one of warning, critical, got "ok"'],
  ])("refuses %j as a usage error before it sends anything", async (args, message) => {
    const result = await status(args)

    expect(result).toMatchObject({ code: 2, stdout: "", targets: [] })
    expect(errorOf(result.stderr)).toMatchObject({ code: "USAGE", message })
  })

  it("previews the requests no answer shapes with --dry-run, names what follows, sends nothing", async () => {
    const result = await status(["--dry-run", "-o", "table"])

    expect(result).toMatchObject({ code: 0, targets: [] })
    expect(result.stdout.split("\n")[0]).toBe(
      `curl '${CLUSTER_URL}/topology' -H 'Accept: application/json'`,
    )
    expect(result.stdout.split("\n").filter((line) => line.startsWith("curl"))).toHaveLength(4)
    expect(result.stderr).toBe(`Note: ${FOLLOWING_READS}\n`)
  })

  it("shows the token request of client credentials in --dry-run, the secret masked", async () => {
    const world = clientCluster([tokenReply("tok-1")])
    const runtime = fakeRuntime({ fetch: world.fetch, env: CLIENT_ENV })

    const result = await execute(run, ["status", "--dry-run"], runtime)

    expect(result.code).toBe(0)
    const notes = result.stderr.trim().split("\n")
    expect(notes).toHaveLength(2)
    expect(notes[0]).toMatch(/^Note: pulse first asks for a token: POST .*client_secret=\*\*\*\.$/)
    expect(notes[1]).toBe(`Note: ${FOLLOWING_READS}`)
    expect([world.forms, world.requests]).toEqual([[], []])
  })

  it("reads in read-only mode, a status being a read", async () => {
    const result = await status(["--read-only"])

    expect(result).toMatchObject({ code: 0, stderr: "" })
  })
})
