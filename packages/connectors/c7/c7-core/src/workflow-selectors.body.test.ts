import { describe, expect, it } from "vitest"
import { chooseWait } from "./advance-plan.js"
import { measure } from "./conditions.js"
import { isWorkflowError, type WorkflowErrorReason } from "./errors.js"
import { multiInstanceBodyOf } from "./multi-instance-body.js"
import { planRetry } from "./retry-plan.js"
import { fakePort } from "./testing/fake-port.js"
import type { WaitState } from "./types.js"

/**
 * The CLI's selectors of a workflow (`wait --until activity:`, `advance --activity-id`, `retry
 * --activity-id`) take the engine's own id, as inspect and status show it, a multi-instance body's
 * included. One instance whose only token is the asynchronous continuation of `approve`'s body:
 * a wait that held at `approve` there would hold before `--execute-jobs` ran the body's job and
 * leave `advance --activity-id approve` nothing to move (#838).
 */
const BODY = multiInstanceBodyOf("approve")
const probe = { id: "p1", ended: false, tree: ["p1"] }
const BODY_JOB = {
  activityId: BODY,
  kind: "asyncContinuation",
  jobId: "j-body",
  retries: 3,
} satisfies WaitState
const view = { id: "p1", state: "ACTIVE", waitingAt: [BODY_JOB], children: [] } as const
/** The root incident of the body's job, once it failed for good. */
const incidents = [
  {
    id: "i1",
    rootCauseIncidentId: "i1",
    incidentType: "failedJob",
    activityId: BODY,
    processInstanceId: "p1",
    configuration: "j-body",
    incidentTimestamp: "2026-12-06T10:00:00.000+0000",
  },
]

/** Finds an instance by the activity its executions wait at, as the engine does. */
function bodyEngine() {
  return fakePort({
    getProcessInstancesCount: (input) => ({
      count: input.query.activityIdIn?.split(",").includes(BODY) === true ? 1 : 0,
    }),
    // an asynchronous continuation before the body starts no run, of the body or of its items
    getHistoricActivityInstancesCount: () => ({ count: 0 }),
  })
}

function reasonOf(fn: () => unknown): WorkflowErrorReason {
  try {
    fn()
  } catch (error) {
    if (isWorkflowError(error)) return error.reason
  }
  throw new Error("expected a WorkflowError")
}

describe("the CLI's selectors at a multi-instance body", () => {
  it("hold nothing at the activity while only its body waits, as advance and retry find none", async () => {
    const port = bodyEngine()

    const measured = await measure(port, probe, [{ kind: "activity", id: "approve" }], false)

    expect(measured).toEqual({ incidents: 0, held: [] })
    expect(port.calls[0]?.input.query.activityIdIn).toBe("approve")
    expect(reasonOf(() => chooseWait(view, "approve"))).toMatchObject({
      kind: "advance-nothing",
      activityId: "approve",
      waiting: [{ activityId: BODY, kind: "asyncContinuation" }],
    })
    expect(planRetry(incidents, { activityId: "approve" })).toEqual([])
  })

  it("name the body by its own id, the wait, the advance and the retry alike", async () => {
    const measured = await measure(bodyEngine(), probe, [{ kind: "activity", id: BODY }], false)

    expect(measured).toEqual({ incidents: 0, held: [`activity:${BODY}`] })
    expect(chooseWait(view, BODY)).toBe(BODY_JOB)
    expect(planRetry(incidents, { activityId: BODY }).map((entry) => entry.incidentId)).toEqual([
      "i1",
    ])
  })
})
