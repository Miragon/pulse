/** `pulse retry` whose requests fail halfway: every entry is reported, then the error. */

import { describe, expect, it } from "vitest"
import { depsOf } from "../../test/support/engine-port.js"
import {
  engineError,
  fakeServer,
  type FakeServer,
  gatewayTimeout,
  json,
  noAnswer,
  noContent,
  text,
} from "../../test/support/fake-fetch.js"
import { retry, type RetryOptions } from "./retry.js"
import { retryText } from "./text-views.js"

const IDS = ["i1", "i2", "i3"] as const
const NOW: RetryOptions = {
  selection: { latest: false },
  incidentIds: IDS,
  filter: {},
  retries: 1,
  executeNow: true,
  variablesShown: false,
  dryRun: false,
}
const INSPECT = "pulse inspect p1"

/** Three failed jobs of p1 whose retries and executions the engine takes. */
function threeJobs(): FakeServer {
  const server = fakeServer()
  for (const [index, id] of IDS.entries()) {
    const incident = {
      id,
      rootCauseIncidentId: id,
      incidentType: "failedJob",
      configuration: `job-${id}`,
      activityId: "book",
      processInstanceId: "p1",
      incidentTimestamp: `2026-01-01T00:00:0${index}.000+0000`,
    }
    server
      .on("GET", `/incident/${id}`, json(incident))
      .on("PUT", `/job/job-${id}/retries`, noContent())
      .on("POST", `/job/job-${id}/execute`, noContent())
  }
  return server
}

async function retried(server: FakeServer, options: RetryOptions = NOW, timeoutMs = 5000) {
  const result = await retry(depsOf(server.fetch, undefined, { timeoutMs }), options)
  if (result.kind !== "view") throw new Error("expected a view")
  return result
}

function executions(server: FakeServer): string[] {
  return server.requests.flatMap((request) => (request.method === "POST" ? [request.path] : []))
}

describe("retry --now when an execution request fails", () => {
  it("reports all three jobs when the second execution times out, and sends no third", async () => {
    const server = threeJobs().on("POST", "/job/job-i2/execute", noAnswer)
    const { view, failure } = await retried(server, NOW, 20)
    expect(view).toEqual({
      retried: 3,
      succeeded: 1,
      failed: 0,
      skipped: 0,
      gone: 0,
      errors: 1,
      incidents: [
        expect.objectContaining({ incidentId: "i1", result: "succeeded" }),
        {
          incidentId: "i2",
          type: "failedJob",
          activityId: "book",
          processInstanceId: "p1",
          jobId: "job-i2",
          action: "retries=1, execute",
          result: "error",
          error: "Request timed out after 20 ms",
          retriesSet: true,
          mayHaveApplied: true,
          next: INSPECT,
        },
        {
          incidentId: "i3",
          type: "failedJob",
          activityId: "book",
          processInstanceId: "p1",
          jobId: "job-i3",
          action: "retries=1, execute",
          result: "retried",
          executed: false,
          next: INSPECT,
        },
      ],
    })
    expect(failure).toMatchObject({ code: "TIMEOUT", details: { mayHaveApplied: true } })
    expect(executions(server)).toEqual(["/job/job-i1/execute", "/job/job-i2/execute"])
    expect(retryText(view, 120)).toBe(
      [
        "INCIDENT  TYPE       ACTIVITY  RESULT     ROOT CAUSE",
        "i1        failedJob  book      succeeded",
        "i2        failedJob  book      error      retries set, outcome unknown: Request timed out after 20 ms",
        "i3        failedJob  book      retried    not executed",
        "",
        "Retried 3, succeeded 1, failed 0, skipped 0, gone 0, errors 1",
        "",
        "Next:",
        `  ${INSPECT}`,
        "",
      ].join("\n"),
    )
  })

  it("claims no unknown outcome for a refused execution", async () => {
    const refused = engineError(403, "AuthorizationException", "no")
    const server = threeJobs().on("POST", "/job/job-i1/execute", refused)
    const { view, failure } = await retried(server)
    expect(view).toMatchObject({ retried: 3, succeeded: 0, errors: 1 })
    expect(view.incidents.map((entry) => entry.result)).toEqual(["error", "retried", "retried"])
    expect(view.incidents[0]).toMatchObject({ retriesSet: true, next: INSPECT })
    expect(view.incidents[0]).not.toHaveProperty("mayHaveApplied")
    expect(failure).toMatchObject({ code: "FORBIDDEN" })
  })

  it("keeps a job that failed again before it, and one whose cause cannot be read", async () => {
    const server = threeJobs()
      .on("POST", "/job/job-i1/execute", engineError(404, "InvalidRequestException", "broken"))
      .on("GET", "/job/job-i1", json({ id: "job-i1" }))
      .on("GET", "/job/job-i1/stacktrace", text("a.B: root", "text/plain"))
      .on("POST", "/job/job-i2/execute", engineError(404, "InvalidRequestException", "broken"))
      .on("GET", "/job/job-i2", gatewayTimeout)
    const { view, failure } = await retried(server)
    expect(view).toMatchObject({ retried: 3, succeeded: 1, failed: 2 })
    expect(view.incidents.map((entry) => entry.result)).toEqual(["failed", "failed", "succeeded"])
    // the read failed, not the write: the engine answered that one, so its job ran
    expect(view.incidents[1]).toMatchObject({ rootCause: "broken" })
    expect(failure).toMatchObject({ code: "JOB_FAILED" })
  })

  it("names no next step for a job retried without --now", async () => {
    const { view } = await retried(threeJobs(), { ...NOW, executeNow: false })
    expect(view.incidents.map((entry) => entry.next)).toEqual([undefined, undefined, undefined])
    for (const entry of view.incidents) expect(entry).not.toHaveProperty("executed")
  })
})

describe("retry when a retries request has an unknown outcome", () => {
  it("says so in its entry, counts it as an error only and executes the others", async () => {
    const server = threeJobs().on("PUT", "/job/job-i2/retries", gatewayTimeout)
    const { view, failure } = await retried(server)
    expect(view).toMatchObject({ retried: 2, succeeded: 2, errors: 1 })
    expect(view.incidents[1]).toMatchObject({
      result: "error",
      error: "HTTP 504 Gateway Timeout",
      mayHaveApplied: true,
      next: INSPECT,
    })
    expect(view.incidents[1]).not.toHaveProperty("retriesSet")
    expect(failure).toMatchObject({ details: { status: 504, mayHaveApplied: true } })
    expect(executions(server)).toEqual(["/job/job-i1/execute", "/job/job-i3/execute"])
  })

  it("reports the unknown outcome after the view, before a refusal of another entry", async () => {
    const server = threeJobs()
      .on("PUT", "/job/job-i1/retries", engineError(403, "AuthorizationException", "no"))
      .on("PUT", "/job/job-i2/retries", gatewayTimeout)
    const { view, failure } = await retried(server)
    expect(view.incidents[0]).not.toHaveProperty("next")
    expect(failure).toMatchObject({ details: { status: 504, mayHaveApplied: true } })
  })
})
