/**
 * `pulse wait` on a Camunda 8 cluster through `run()`, on an in-process cluster whose instances
 * change while the CLI sleeps: each condition and failure by its exit code, what counts only once
 * it was shown for 10 s, a wait right after a start, the requests of a poll, the options that only
 * Camunda 7 serves, `--dry-run` and a read-only profile.
 */

import { describe, expect, it } from "vitest"
import { problemOf } from "../../../test/support/c8-cluster-world.js"
import type { EngineAnswer } from "../../../test/support/c8-loopback.js"
import { instancesWorld, type PlainInstance } from "../../../test/support/cluster-inspection.js"
import { changingWorld, type Moment } from "../../../test/support/cluster-waiting.js"
import { CLUSTER_URL, fakeCluster } from "../../../test/support/fake-cluster.js"
import { execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { FOLLOWING_LOOKS } from "../../workflow/cluster-wait.js"
import { run } from "../run.js"

const SEARCH = "POST /v2/process-instances/search"
const ORDER: PlainInstance = { key: "10", businessId: "B-1", at: 0, entered: ["Start"] }
const LABEL: PlainInstance = { key: "11", businessId: "B-1", parent: "10", at: 5 }
const ENDED: PlainInstance = { ...ORDER, ended: true }
const BROKEN: PlainInstance = { ...ORDER, incident: true }

const DIAGRAM = `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"><bpmn:process id="pulse-order"><bpmn:startEvent id="Start"/><bpmn:serviceTask id="Pack"/></bpmn:process></bpmn:definitions>`

async function wait(args: readonly string[], ...moments: readonly Moment[]) {
  const world = changingWorld(moments)
  const answer: EngineAnswer = (request) =>
    request.target.endsWith("/xml")
      ? { raw: DIAGRAM, contentType: "text/xml" }
      : world.answer(request)
  const cluster = fakeCluster(answer)
  const runtime = fakeRuntime({ fetch: cluster.fetch, onSleep: world.onSleep })
  const outcome = await execute(run, ["wait", "--flavor", "camunda8", ...args], runtime)
  const targets = cluster.requests.map(({ method, target }) => `${method} ${target}`)
  return { ...outcome, targets, requests: cluster.requests }
}

const viewOf = (stdout: string) => JSON.parse(stdout) as Record<string, unknown>

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

describe("pulse wait on a cluster", () => {
  it("waits until the instance ended and prints its view with what it waited for", async () => {
    const result = await wait(["10", "--until", "ended"], [0, [ORDER]], [1000, [ENDED]])

    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(viewOf(result.stdout)).toMatchObject({
      id: "10",
      state: "COMPLETED",
      waited: { until: "ended", elapsedMs: 1750, polls: 4 },
      next: ["pulse inspect 10 --history"],
    })
  })

  it("sends one search a poll, and none that changes anything", async () => {
    const result = await wait(["10", "--until", "ended"], [0, [ORDER]], [700, [ENDED]])
    expect(result.targets.slice(0, 5)).toEqual([
      "GET /v2/topology",
      SEARCH,
      SEARCH,
      SEARCH,
      "GET /v2/process-instances/10",
    ])
  })

  it("holds once the instance or one it called entered the activity", async () => {
    const packing = { ...LABEL, entered: ["Pack"] }
    const args = ["--business-key", "B-1", "--until", "ended", "--until", "activity:Pack"]
    const result = await wait(args, [0, [ORDER, LABEL]], [200, [ORDER, packing]])

    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(viewOf(result.stdout)).toMatchObject({ id: "10", waited: { until: "activity:Pack" } })
  })

  it("prints the wait as a row of the table", async () => {
    const result = await wait(["10", "--until", "ended", "-o", "table"], [0, [ENDED]])
    expect(result.stdout).toMatch(/^Waited\s+ended after 0ms \(1 poll\)$/m)
  })

  it("finds an instance that the cluster does not show yet, by its key and its business key", async () => {
    for (const named of [["10"], ["--business-key", "B-1"]]) {
      const result = await wait([...named, "--until", "ended"], [0, []], [3000, [ENDED]])
      expect(result, named.join(" ")).toMatchObject({ code: 0, stderr: "" })
      expect(viewOf(result.stdout)).toMatchObject({ waited: { elapsedMs: 3750 } })
    }
  })

  it("follows the order, though the cluster shows the instance it called first", async () => {
    const label = { ...LABEL, ended: true } as const
    const args = ["--business-key", "B-1", "--until", "ended"]
    const late = await wait(args, [0, [label]], [700, [ORDER, label]], [5000, [ENDED, label]])
    expect(late).toMatchObject({ code: 0, stderr: "" })
    expect(viewOf(late.stdout)).toMatchObject({ id: "10", waited: { elapsedMs: 5750 } })
  })

  it("fails at a deadline before the order shows: WAIT_TIMEOUT, exit 9", async () => {
    const label = { ...LABEL, ended: true } as const
    const args = ["--business-key", "B-1", "--until", "ended", "--wait-timeout", "5s"]
    const result = await wait(args, [0, [label]], [7000, [ORDER, label]])
    expect(result.code).toBe(9)
    expect(viewOf(result.stdout)).toMatchObject({ id: "11", parentId: "10", state: "COMPLETED" })
    expect(viewOf(result.stdout)).not.toHaveProperty("waited")
    expect(errorOf(result.stderr)).toMatchObject({
      code: "WAIT_TIMEOUT",
      hint: expect.stringContaining("does not show the instance that called it") as unknown,
    })
  })

  it.each([
    [3000, 0, "COMPLETED"],
    [60_000, 5, undefined],
  ])("reads a view that lags for %d ms again, for 10 s: exit %d", async (lag, code, state) => {
    let slept = 0
    const world = instancesWorld([ENDED])
    const target = "/v2/process-instances/10"
    const lagging: EngineAnswer = (request) =>
      request.target === target && slept < lag
        ? problemOf(404, "NOT_FOUND", "Process Instance with key '10' not found", target)
        : world(request)
    const onSleep = (ms: number) => {
      slept += ms
    }
    const runtime = fakeRuntime({ fetch: fakeCluster(lagging).fetch, onSleep })
    const argv = ["wait", "--flavor", "camunda8", "10", "--until", "ended"]
    const result = await execute(run, argv, runtime)
    expect(result.code).toBe(code)
    expect(slept).toBe(state === undefined ? 10_000 : 3750)
    if (state !== undefined) expect(viewOf(result.stdout)).toMatchObject({ state })
  })

  it("keeps the instance it selected where another of its business key starts", async () => {
    const twin = { ...ORDER, key: "20", at: 9 }
    const args = ["--business-key", "B-1", "--until", "ended"]
    const result = await wait(args, [0, [ORDER]], [700, [ENDED, twin]])
    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(viewOf(result.stdout)).toMatchObject({ id: "10" })
  })

  it("knows none after 10 s: NOT_FOUND, exit 5", async () => {
    const result = await wait(["10", "--until", "ended"], [0, []])
    expect(result).toMatchObject({ code: 5, stdout: "" })
    expect(errorOf(result.stderr)).toMatchObject({ code: "NOT_FOUND" })
  })
})

describe("how pulse wait fails on a cluster", () => {
  it("fails with INCIDENT, exit 9 after the view, once the incident was shown for 10 s", async () => {
    const result = await wait(["10", "--until", "ended"], [0, [BROKEN]])

    expect(result.code).toBe(9)
    expect(viewOf(result.stdout)).toMatchObject({ id: "10" })
    expect(viewOf(result.stdout)).not.toHaveProperty("waited")
    expect(errorOf(result.stderr)).toMatchObject({ code: "INCIDENT" })
  })

  it("passes over an incident that was just resolved", async () => {
    const args = ["10", "--until", "ended"]
    const result = await wait(args, [0, [BROKEN]], [4000, [ORDER]], [15_000, [ENDED]])
    expect(result).toMatchObject({ code: 0, stderr: "" })
  })

  it("keeps waiting with --no-fail-on-incident, and holds for --until incident", async () => {
    const despite = ["10", "--until", "ended", "--no-fail-on-incident"]
    expect(await wait(despite, [0, [BROKEN]], [20_000, [ENDED]])).toMatchObject({ code: 0 })
    const wanted = await wait(["10", "--until", "incident"], [0, [BROKEN]])
    expect(viewOf(wanted.stdout)).toMatchObject({ waited: { until: "incident" } })
  })

  it("fails with INSTANCE_ENDED where the instance ended before the activity", async () => {
    const result = await wait(["10", "--until", "activity:Pack"], [0, [ENDED]])
    expect(result.code).toBe(9)
    expect(errorOf(result.stderr)).toMatchObject({ code: "INSTANCE_ENDED" })
  })

  it("fails with WAIT_TIMEOUT once --wait-timeout is over", async () => {
    const args = ["10", "--until", "ended", "--wait-timeout", "3s", "--no-variables"]
    const result = await wait(args, [0, [ORDER]])
    expect(result.code).toBe(9)
    expect(viewOf(result.stdout)).not.toHaveProperty("variables")
    expect(errorOf(result.stderr)).toMatchObject({
      code: "WAIT_TIMEOUT",
      data: { until: ["ended"], elapsedMs: 3000 },
    })
  })

  it.each([
    [403, 4, "FORBIDDEN"],
    [500, 7, "HTTP_SERVER_ERROR"],
  ])(
    "fails as on Camunda 7 where a later look is answered %d: exit %d",
    async (status, exit, code) => {
      const target = "/v2/process-instances/search"
      const world = instancesWorld([ORDER])
      let searches = 0
      const failing: EngineAnswer = (request) => {
        if (request.target === target) searches += 1
        return searches > 2 ? problemOf(status, "No", "no", target) : world(request)
      }
      const runtime = fakeRuntime({ fetch: fakeCluster(failing).fetch })
      const argv = ["wait", "--flavor", "camunda8", "10", "--until", "ended"]
      const result = await execute(run, argv, runtime)
      expect(result).toMatchObject({ code: exit, stdout: "" })
      expect(errorOf(result.stderr)).toMatchObject({ code })
    },
  )

  it("names an activity no process has after 10 s, and what is close: USAGE", async () => {
    const result = await wait(["10", "--until", "activity:Pakc"], [0, [ORDER]])
    expect(result).toMatchObject({ code: 2, stdout: "" })
    expect(errorOf(result.stderr)).toMatchObject({
      message: "--until activity:Pakc: no such element in the BPMN of pulse-order",
      hint: expect.stringContaining("Did you mean activity:Pack?") as unknown,
    })
  })

  it("names the waits to choose from where several instances carry the business key", async () => {
    const twin = { ...ORDER, key: "20", at: 9 }
    const args = ["--business-key", "B-1", "--until", "ended", "--wait-timeout", "2m"]
    const result = await wait(args, [0, [ORDER, twin]])
    expect(result.code).toBe(2)
    expect(errorOf(result.stderr).hint).toContain(
      "pulse wait 20 --flavor camunda8 --until ended --wait-timeout 2m, pulse wait 10 ",
    )
  })
})

describe("what pulse wait refuses on a cluster before it sends anything", () => {
  it.each<[readonly string[], string]>([
    [["10"], "needs --until"],
    [["10", "--until", "idle"], 'cannot wait until "idle"'],
    [["10", "--until", "task"], 'cannot wait until "task"'],
    [["10", "--until", "ended", "--until", "task:approve"], 'cannot wait until "task:approve"'],
    [["10", "--until", "activity:"], 'cannot wait until "activity:"'],
    [["10", "--until", "activity:Pack#multiInstanceBody"], "cannot wait until"],
    [["10", "--until", "done"], 'cannot wait until "done"'],
    [["10", "--until", "ended", "--execute-jobs"], "takes no --execute-jobs"],
    [["--batch", "b-1"], "takes no --batch on"],
    [["--batch", "b-1", "--execute-jobs"], "takes no --batch and no --execute-jobs"],
    [["--business-key", "B-1", "--latest", "--until", "ended"], "takes no --latest"],
    [["--process-definition-key", "order", "--until", "ended"], "--business-key"],
    [["f81d4fae-7dec-11d0", "--until", "ended"], "is no process instance key"],
    [["10", "--until", "ended", "--wait-timeout", "soon"], "--wait-timeout"],
  ])("%j", async (args, message) => {
    for (const more of [[], ["--dry-run"]]) {
      const result = await wait([...args, ...more], [0, [ENDED]])
      expect(result).toMatchObject({ code: 2, stdout: "", targets: [] })
      expect(errorOf(result.stderr)).toMatchObject({
        code: "USAGE",
        message: expect.stringContaining(message) as unknown,
      })
    }
  })

  it.each<[readonly string[], string]>([
    [["10"], "its jobs wait for workers .* Name what to wait for: --until ended"],
    [["10", "--until", "idle"], "its jobs wait for workers"],
    [["10", "--until", "task:approve"], "completed task as open"],
    [["10", "--until", "activity:Pack#multiInstanceBody"], "has the id of its activity"],
    [
      ["10", "--until", "done"],
      "^Name what to wait for: --until ended, --until incident or --until activity:<id>.",
    ],
    [["--batch", "b-1"], "Workers run the jobs of a cluster, it has no batches"],
    [["--process-definition-key", "order", "--until", "ended"], "is often the one before"],
  ])("says why not %j", async (args, reason) => {
    const result = await wait(args, [0, [ENDED]])
    expect(errorOf(result.stderr).hint).toMatch(new RegExp(reason))
  })

  it("previews the topology and the first look with --dry-run", async () => {
    const result = await wait(["10", "--until", "ended", "--dry-run", "-o", "table"], [0, []])
    expect(result).toMatchObject({ code: 0, targets: [] })
    expect(result.stdout.trim().split("\n")).toEqual([
      `curl '${CLUSTER_URL}/topology' -H 'Accept: application/json'`,
      expect.stringMatching(/process-instances\/search.*"\$in":\["10"\]/),
    ])
    expect(result.stderr).toBe(`Note: ${FOLLOWING_LOOKS}\n`)
  })

  it("waits in read-only mode, a wait being a read", async () => {
    const result = await wait(["10", "--until", "ended", "--read-only"], [0, [ENDED]])
    expect(result).toMatchObject({ code: 0, stderr: "" })
  })
})
