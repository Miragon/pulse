/**
 * `pulse inspect` on a Camunda 8 cluster through `run()`, on in-process clusters: the instance by
 * its key, a value beyond 2^53 digit for digit, the options that leave a part out or add one, and
 * the selection by business key and BPMN process id over instances that call each other, down to
 * its refusals; an incident's message and its text, a read that fails, an id no cluster gives, an
 * unknown one, `--dry-run` and a read-only profile.
 */

import { describe, expect, it } from "vitest"
import { clusterWorld, INSTANCE_KEY, problemOf } from "../../../test/support/c8-cluster-world.js"
import type { EngineAnswer } from "../../../test/support/c8-loopback.js"
import { instancesWorld, type PlainInstance } from "../../../test/support/cluster-inspection.js"
import { CLUSTER_URL, fakeCluster } from "../../../test/support/fake-cluster.js"
import { execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { FOLLOWING_INSPECTION } from "../../workflow/cluster-inspect.js"
import { incidentSaying } from "../../../test/support/status-cases-c8.js"
import { run } from "../run.js"

const C8 = ["--flavor", "camunda8"]

async function inspect(args: readonly string[], answer: EngineAnswer = clusterWorld) {
  const cluster = fakeCluster(answer)
  const outcome = await execute(
    run,
    ["inspect", ...C8, ...args],
    fakeRuntime({ fetch: cluster.fetch }),
  )
  const targets = cluster.requests.map(({ method, target }) => `${method} ${target}`)
  return { ...outcome, targets, requests: cluster.requests }
}

const viewOf = (stdout: string) => JSON.parse(stdout) as Record<string, unknown>

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

/** An order and the label it called, which carries its business key and started after it. */
const ORDER: PlainInstance = { key: "10", businessId: "B-1", at: 0 }
const LABEL: PlainInstance = {
  key: "11",
  businessId: "B-1",
  process: "pulse-label",
  parent: "10",
  at: 5,
}
const ENDED: PlainInstance = { key: "20", businessId: "B-2", at: 10, ended: true }
const TWIN: PlainInstance = { key: "21", businessId: "B-2", at: 20 }
const SHOP = instancesWorld([ORDER, LABEL, ENDED, TWIN])

describe("pulse inspect on a cluster by key", () => {
  it("prints where the instance waits, its variables digit for digit and what is unread", async () => {
    const result = await inspect([INSTANCE_KEY])

    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(viewOf(result.stdout)).toMatchObject({
      id: INSTANCE_KEY,
      businessKey: "ORD-1001",
      state: "ACTIVE",
      waitingAt: [
        {
          kind: "workerTask",
          activityId: "Activity_ChargePayment",
          jobId: "9007199254741003",
          taskType: "charge-payment",
          retries: 3,
        },
      ],
      incidents: [],
      children: [],
      unread: [
        "waitingAt.activityType",
        "waitingAt.workerId",
        "waitingAt.lockExpirationTime",
        "waitingAt.errorMessage",
      ],
      next: [],
    })
    expect(result.stdout).toContain('"variables":{"big":9223372036854775807}')
    expect(viewOf(result.stdout)).not.toHaveProperty("timeline")
  })

  it("leaves the variables out with --no-variables and adds the path with --history", async () => {
    const result = await inspect([INSTANCE_KEY, "--no-variables", "--history"])

    const view = viewOf(result.stdout)
    expect(view).not.toHaveProperty("variables")
    expect(view.timeline).toMatchObject([
      { activityId: "Event_OrderReceived" },
      { activityId: "Activity_ChargePayment" },
    ])
  })

  it("refuses an id no cluster gives as a usage error, sending nothing, with --dry-run too", async () => {
    const ids = ["f81d4fae-7dec-11d0", "391a7907-c652-11f1", "", "1e5", "9223372036854775808"]
    for (const args of ids.flatMap((id) => [[id], [id, "--dry-run"]])) {
      const result = await inspect(args)
      expect(result, args.join(" ")).toMatchObject({ code: 2, stdout: "", targets: [] })
      expect(errorOf(result.stderr)).toMatchObject({ code: "USAGE" })
    }
  })

  it("refuses a filter or --latest beside the id, sending nothing", async () => {
    for (const filter of ["--latest", "--business-key=B-1", "--process-definition-key=order"]) {
      const result = await inspect([INSTANCE_KEY, filter])
      expect(result, filter).toMatchObject({ code: 2, stdout: "", targets: [] })
    }
  })

  it.each([
    [403, 4, "FORBIDDEN"],
    [500, 7, "HTTP_SERVER_ERROR"],
  ])("fails as on Camunda 7 where a read is answered %d: exit %d", async (status, code, name) => {
    const target = "/v2/variables/search"
    const failing: EngineAnswer = (request) =>
      request.target === target ? problemOf(status, "No", "no", target) : clusterWorld(request)
    const result = await inspect([INSTANCE_KEY, "--no-variables"], failing)

    expect(result).toMatchObject({ code, stdout: "" })
    expect(errorOf(result.stderr)).toMatchObject({ code: name })
  })

  it("prints an incident's first line whole and with --stacktrace 200 lines of its text", async () => {
    const first = `java.lang.IllegalStateException: ${"x".repeat(400)}`
    const text = [first, ...Array.from({ length: 249 }, (_, at) => `\tat line ${at}`), "", ""]
    const world = incidentSaying(text.join("\r\n"))
    const plain = await inspect([INSTANCE_KEY], world)
    const traced = await inspect([INSTANCE_KEY, "--stacktrace"], world)

    expect(viewOf(plain.stdout).incidents).toMatchObject([{ message: first }])
    expect(plain.stdout).not.toContain("stacktrace")
    expect(viewOf(traced.stdout).incidents).toMatchObject([{ stacktrace: text.slice(0, 200) }])
  })

  it("ends a short text at its last line and leaves an empty first line out", async () => {
    const result = await inspect([INSTANCE_KEY, "--stacktrace"], incidentSaying("\nCaused\n\n"))

    const [incident] = viewOf(result.stdout).incidents as Record<string, unknown>[]
    expect(incident).toMatchObject({ stacktrace: ["", "Caused"] })
    expect(incident).not.toHaveProperty("message")
  })

  it("knows no instance of a key the cluster answers with its 404: NOT_FOUND, exit 5", async () => {
    const unknown: EngineAnswer = (request) =>
      request.target === "/v2/process-instances/7"
        ? problemOf(404, "NOT_FOUND", "Process Instance with key '7' not found", request.target)
        : clusterWorld(request)
    const result = await inspect(["7"], unknown)

    expect(result).toMatchObject({ code: 5, stdout: "" })
    expect(errorOf(result.stderr)).toMatchObject({
      code: "NOT_FOUND",
      message: "The cluster has no process instance 7, running or ended",
    })
  })

  it("previews the topology and the instance with --dry-run, names what follows, sends nothing", async () => {
    const result = await inspect([INSTANCE_KEY, "--dry-run", "-o", "table"])

    expect(result).toMatchObject({ code: 0, targets: [] })
    expect(result.stdout.trim().split("\n")).toEqual([
      `curl '${CLUSTER_URL}/topology' -H 'Accept: application/json'`,
      `curl '${CLUSTER_URL}/process-instances/${INSTANCE_KEY}' -H 'Accept: application/json'`,
    ])
    expect(result.stderr).toBe(`Note: ${FOLLOWING_INSPECTION}\n`)
  })

  it("reads in read-only mode, an inspection being a read", async () => {
    expect(await inspect([INSTANCE_KEY, "--read-only"])).toMatchObject({ code: 0, stderr: "" })
  })
})

describe("pulse inspect on a cluster by business key and process", () => {
  it.each([
    [["--business-key", "B-1"], "10"],
    [["--business-key", "B-1", "--latest"], "10"],
    [["--business-key", "B-1", "--process-definition-key", "pulse-label"], "11"],
    [["--process-definition-key", "pulse-label", "--latest"], "11"],
    [["--business-key", "B-2", "--latest"], "21"],
  ])("%j selects %s", async (args, id) => {
    const result = await inspect(args, SHOP)

    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(viewOf(result.stdout)).toMatchObject({ id })
  })

  it("names the candidates of a key that several carry, running before ended: USAGE", async () => {
    const result = await inspect(["--business-key", "B-2", "--history"], SHOP)

    expect(result).toMatchObject({ code: 2, stdout: "" })
    expect(errorOf(result.stderr)).toMatchObject({
      code: "USAGE",
      message: 'Business key "B-2" matches 2 process instances',
      hint: expect.stringContaining(
        "Choose one: pulse inspect 21 --flavor camunda8 --history, pulse inspect 20 ",
      ) as unknown,
      data: {
        candidates: [
          { id: "21", state: "ACTIVE" },
          { id: "20", state: "COMPLETED" },
        ],
      },
    })
  })

  const labels = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      ...LABEL,
      key: String(100 + index),
      at: 10 + index,
    }))

  it("selects the one order among more called instances than its first matches", async () => {
    const result = await inspect(["--business-key", "B-1"], instancesWorld([ORDER, ...labels(12)]))

    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ id: "10" })
  })

  it("leaves it open where the instances an order called fill the 1,000 it reads, and says so", async () => {
    const world = instancesWorld([ORDER, ...labels(1000)])
    const result = await inspect(["--business-key", "B-1"], world)

    expect(errorOf(result.stderr)).toMatchObject({
      code: "USAGE",
      message: expect.stringContaining("the cluster holds more") as unknown,
      data: { candidates: [{ id: "10" }] },
    })
  })

  it("finds none that carries the key: NOT_FOUND, exit 5, no history level named", async () => {
    const result = await inspect(["--business-key", "B-9"], SHOP)

    expect(result.code).toBe(5)
    expect(errorOf(result.stderr)).toMatchObject({
      message: 'No process instance with business key "B-9"',
    })
    expect(result.stderr).not.toMatch(/history level|process-instance list/)
  })
})
