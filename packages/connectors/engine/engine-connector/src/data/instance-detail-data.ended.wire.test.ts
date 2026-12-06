import { afterEach, describe, expect, it } from "vitest"
import {
  clientFor,
  startFakeEngine,
  type FakeEngine,
  type FakeReply,
  type FakeRoutes,
} from "../tools/test-support/fake-engine.js"
import { buildInstanceDetailData } from "./instance-detail-data.js"

// #574: once its last user task completed the instance, the view's refresh read its record, its
// tree and its variables in one round, which a Camunda 7 engine answers for an ended instance with
// 404, 404 and 500 NullValueException (CIB seven 2.2), and the view said an engine error for a
// completion that succeeded. By c7-core's rules (`isGone`, `endedInHistory`) it reads the instance
// as ended from its history now; every other failure still fails the view, the first in the reads'
// order whichever answered first.

const ID = "pi-1"
const DEFINITION = "invoice:1:abc"
const XML = `<definitions><process id="invoice" name="Invoice"><userTask id="review" name="Review"/></process></definitions>`

const MISSING: FakeReply = {
  status: 404,
  body: {
    type: "InvalidRequestException",
    message: `Process instance with id ${ID} does not exist`,
  },
}
const ENDED_VARIABLES: FakeReply = {
  status: 500,
  body: { type: "NullValueException", message: "execution is null" },
}
const ENGINE_FAILURE: FakeReply = {
  status: 500,
  body: { type: "ProcessEngineException", message: "boom" },
}
const WRONG_ROOT: FakeReply = { status: 404, body: { type: "NotFoundException", message: "x" } }

const HISTORY = {
  id: ID,
  processDefinitionId: DEFINITION,
  processDefinitionKey: "invoice",
  businessKey: "INV-7",
  superProcessInstanceId: "caller-1",
  startTime: "2026-12-01T09:00:00.000+0000",
  endTime: "2026-12-06T10:00:00.000+0000",
  state: "COMPLETED",
}

/** The engine after the last task completed the instance: the runtime holds none of it. */
const ENDED: FakeRoutes = {
  [`GET /process-instance/${ID}`]: MISSING,
  [`GET /process-instance/${ID}/activity-instances`]: MISSING,
  [`GET /process-instance/${ID}/variables`]: ENDED_VARIABLES,
  "GET /incident": { body: [] },
  "GET /incident/count": { body: { count: 0 } },
  "GET /task": { body: [] },
  "GET /task/count": { body: { count: 0 } },
  [`GET /history/process-instance/${ID}`]: { body: HISTORY },
  "GET /history/variable-instance": {
    body: [
      { name: "decision", type: "String", value: "approve", activityInstanceId: ID },
      { name: "amount", type: "Long", value: 42, activityInstanceId: ID },
      // A variable of the task's own scope is no variable of the instance's.
      { name: "comment", type: "String", value: "ok", activityInstanceId: "review:1" },
    ],
  },
  [`GET /process-definition/${DEFINITION}/xml`]: { body: { id: DEFINITION, bpmn20Xml: XML } },
}

/** The runtime's answers while the instance still ran (its record, tree and variables). */
const RUNNING: FakeRoutes = {
  [`GET /process-instance/${ID}`]: {
    body: {
      id: ID,
      definitionId: DEFINITION,
      businessKey: "INV-7",
      suspended: false,
      ended: false,
    },
  },
  [`GET /process-instance/${ID}/activity-instances`]: {
    body: { id: ID, activityId: "invoice", childActivityInstances: [] },
  },
  [`GET /process-instance/${ID}/variables`]: { body: {} },
}

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

async function build(routes: FakeRoutes) {
  const engine = await startFakeEngine(routes)
  engines.push(engine)
  const data = buildInstanceDetailData(clientFor(engine), "prod", { processInstanceId: ID })
  return { data, engine }
}

const historyReads = (engine: FakeEngine) =>
  engine.requests.filter((request) => request.path.startsWith("/history/"))

describe("the instance view of an instance that ended (#574)", () => {
  it("reads the instance its last task completed as ended, from its history", async () => {
    const { data, engine } = await build(ENDED)
    expect(await data).toMatchObject({
      instance: { id: ID, definitionId: DEFINITION, businessKey: "INV-7", ended: true },
      processDefinitionName: "Invoice",
      definitionKey: "invoice",
      callerInstanceId: "caller-1",
      startTime: "2026-12-01T09:00:00.000+0000",
      activityTree: null,
      activeActivityIds: [],
      variables: {
        decision: { type: "String", value: "approve" },
        amount: { type: "Long", value: 42 },
      },
      incidents: [],
      incidentCount: 0,
      openTasks: [],
      openTaskCount: 0,
      diagramDefinitionId: DEFINITION,
      // Below history level audit the history holds none: an empty map would count nothing.
      variablesFromHistory: true,
    })
    expect((await data).instance.suspended).toBe(false)
    expect(Object.keys((await data).variables)).toEqual(["decision", "amount"])
    // The record once (its caller and start come with it), its own scope's variables raw, paged.
    expect(historyReads(engine).map((request) => [request.path, request.query])).toEqual([
      [`/history/process-instance/${ID}`, {}],
      [
        "/history/variable-instance",
        {
          processInstanceId: ID,
          activityInstanceIdIn: ID,
          deserializeValues: "false",
          firstResult: "0",
          maxResults: "500",
        },
      ],
    ])
  })

  it("marks its variables as its history's, which below history level audit holds none", async () => {
    const { data } = await build({ ...ENDED, "GET /history/variable-instance": { body: [] } })
    // An empty map from a history at level activity: the view counts it unknown, never 0.
    expect(await data).toMatchObject({
      instance: { ended: true },
      variables: {},
      variablesFromHistory: true,
    })
  })

  it.each([
    ["its record answers 404", `GET /process-instance/${ID}`, MISSING],
    ["its tree answers 404", `GET /process-instance/${ID}/activity-instances`, MISSING],
    [
      "its variables answer 500 NullValueException",
      `GET /process-instance/${ID}/variables`,
      ENDED_VARIABLES,
    ],
  ])("reads it as ended when it ended between the reads and %s", async (_case, read, reply) => {
    const { data } = await build({ ...ENDED, ...RUNNING, [read]: reply })
    expect((await data).instance).toMatchObject({ id: ID, ended: true })
  })
})

describe("an instance the runtime does not hold, whose history records no end", () => {
  it.each([
    ["an id the engine never held, or history level none", { status: 404, body: MISSING.body }],
    ["a history that says it still runs", { body: { ...HISTORY, endTime: null, state: "ACTIVE" } }],
    [
      "a history that says it is suspended",
      { body: { ...HISTORY, endTime: null, state: "SUSPENDED" } },
    ],
  ])("fails with the runtime's answer: %s", async (_case, history: FakeReply) => {
    const { data } = await build({ ...ENDED, [`GET /history/process-instance/${ID}`]: history })
    await expect(data).rejects.toThrow(`[404 InvalidRequestException] Process instance with id`)
  })
})

describe("every other failure still fails the view (invariant 7)", () => {
  it.each([
    ["the record's engine failure", `GET /process-instance/${ID}`, ENGINE_FAILURE, /\[500 Process/],
    [
      "a wrong REST root",
      `GET /process-instance/${ID}/activity-instances`,
      WRONG_ROOT,
      /\[404 Not/,
    ],
    [
      "a failed count beside the gone reads",
      "GET /incident/count",
      ENGINE_FAILURE,
      /\[500 Process/,
    ],
    ["a failed task list beside the gone reads", "GET /task", ENGINE_FAILURE, /\[500 Process/],
  ])("%s", async (_case, read, reply, message) => {
    const { data } = await build({ ...ENDED, [read]: reply })
    await expect(data).rejects.toThrow(message)
  })

  it("names the first failure in the reads' order, never the one that answered first", async () => {
    let countFailed: () => void = () => undefined
    const counted = new Promise<void>((resolve) => {
      countFailed = resolve
    })
    const { data } = await build({
      ...ENDED,
      ...RUNNING,
      "GET /incident/count": () => {
        countFailed()
        return { status: 500, body: { type: "ProcessEngineException", message: "count broke" } }
      },
      // The variables fail well after the count did.
      [`GET /process-instance/${ID}/variables`]: async () => {
        await counted
        await new Promise((resolve) => setTimeout(resolve, 100))
        return ENGINE_FAILURE
      },
    })
    await expect(data).rejects.toThrow(/\[500 ProcessEngineException\] boom/)
  })

  it("never reads the history for a failure that says no instance is gone", async () => {
    const { data, engine } = await build({
      ...ENDED,
      ...RUNNING,
      [`GET /process-instance/${ID}/variables`]: ENGINE_FAILURE,
    })
    await expect(data).rejects.toThrow(/\[500 ProcessEngineException\] boom/)
    expect(historyReads(engine)).toEqual([])
  })

  it.each([
    ["its history record", `GET /history/process-instance/${ID}`],
    ["its historic variables", "GET /history/variable-instance"],
  ])("fails when the ended instance's read of %s fails", async (_case, read) => {
    const { data } = await build({ ...ENDED, [read]: ENGINE_FAILURE })
    await expect(data).rejects.toThrow(/\[500 ProcessEngineException\] boom/)
  })
})
