import { IncidentTypes } from "@miragon/pulse-c8-core"
import { IncidentId } from "@miragon/pulse-engine-core"
import type { EngineConnection, EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { OperationReferences } from "../src/commands/operation-references.js"
import { C8Adapter } from "../src/index.js"
import {
  fakeCamundaRest,
  problem,
  REST_URL,
  type RestRoute,
  TOPOLOGY,
} from "./support/fake-camunda-rest.js"

const WRITES: EngineConnection = {
  endpoint: REST_URL,
  credentials: { kind: "none" },
  readOnly: false,
}
const BASIC: EngineCredentials = { kind: "basic", username: "ops", password: "ops-secret" }
const OPEN = {
  route: "GET /incidents/7",
  answer: {
    incidentKey: "7",
    processInstanceKey: "200",
    processDefinitionKey: "100",
    processDefinitionId: "pulse-order",
    elementId: "Activity_ChargePayment",
    errorType: "JOB_NO_RETRIES",
    errorMessage: "the card gateway is unreachable",
    state: "ACTIVE",
    creationTime: "2026-12-08T10:00:00.000Z",
    jobKey: "400",
  },
}
const NO_CONTENT = new Response(null, { status: 204 })
const JOB = { route: "PATCH /jobs/400", answer: NO_CONTENT }
const RESOLUTION = { route: "POST /incidents/7/resolution", answer: NO_CONTENT }
const REFERENCE_OF_THE_WORDS_2048_AND_5 = 2 ** 32 + 5
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."

function retryOver(routes: readonly RestRoute[], connection: EngineConnection = WRITES) {
  const camunda = fakeCamundaRest(routes)
  const references = new OperationReferences((words) => words.fill(2048, 0, 1).fill(5, 1))
  const commands = new C8Adapter(camunda.send, () => Date.now(), references).commands(connection)
  return { camunda, commands }
}

describe("the C8 adapter's commands on a connection that writes", () => {
  test("answer the retry, the variable and the cancel port, no other, and take a reference to send", () => {
    const { commands } = retryOver([])

    expect(Object.keys(commands ?? {}).sort()).toEqual([
      "cancelInstance",
      "retriesIncidentType",
      "retryIncident",
      "setVariable",
      "withOperationReference",
    ])
  })

  test("take, by c8-core's rule, an incident whose job ran out of retries alone", () => {
    const { commands } = retryOver([])
    const taken = IncidentTypes.WORDS.filter((type) => commands?.retriesIncidentType?.(type))

    expect(taken).toEqual([
      "AD_HOC_SUB_PROCESS_NO_RETRIES",
      "EXECUTION_LISTENER_NO_RETRIES",
      "JOB_NO_RETRIES",
      "TASK_LISTENER_NO_RETRIES",
    ])
    expect(commands?.retriesIncidentType?.("UNHANDLED_ERROR_EVENT")).toBe(false)
  })

  test("retry an incident over the adapter's wire, one minted reference in both bodies", async () => {
    const { camunda, commands } = retryOver([TOPOLOGY, OPEN, JOB, RESOLUTION], {
      ...WRITES,
      credentials: BASIC,
    })

    await commands?.retryIncident?.(IncidentId("7"))

    expect(camunda.requests.map(({ route }) => route)).toEqual([
      "GET /topology",
      "GET /incidents/7",
      "PATCH /jobs/400",
      "POST /incidents/7/resolution",
    ])
    expect(camunda.requests.slice(2).map(({ body }) => body)).toEqual([
      `{"changeset":{"retries":1},"operationReference":${String(REFERENCE_OF_THE_WORDS_2048_AND_5)}}`,
      `{"operationReference":${String(REFERENCE_OF_THE_WORDS_2048_AND_5)}}`,
    ])
    expect(new Set(camunda.requests.map(({ authorization }) => authorization))).toEqual(
      new Set([`Basic ${Buffer.from("ops:ops-secret").toString("base64")}`]),
    )
  })

  test("name the permission a refused job update needs, in the cluster's words", async () => {
    const { camunda, commands } = retryOver([
      TOPOLOGY,
      OPEN,
      { route: "PATCH /jobs/400", answer: problem(403, "FORBIDDEN", "Unauthorized to perform") },
    ])

    await expect(commands?.retryIncident?.(IncidentId("7"))).rejects.toMatchObject({
      name: "RuntimeError",
      failure: "forbidden",
      mayHaveApplied: false,
      message: expect.stringContaining("403") as unknown,
      hint: "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with.",
    })
    expect(camunda.requests.map(({ route }) => route)).not.toContain(RESOLUTION.route)
  })

  test("say a resolution the cluster answered 504 may have applied", async () => {
    const { commands } = retryOver([
      TOPOLOGY,
      OPEN,
      JOB,
      { route: RESOLUTION.route, answer: problem(504, "DEADLINE_EXCEEDED", "Listeners ran late") },
    ])

    await expect(commands?.retryIncident?.(IncidentId("7"))).rejects.toMatchObject({
      failure: "engineFailure",
      mayHaveApplied: true,
    })
  })

  test.each([
    ["the cluster answered 504", problem(504, "DEADLINE_EXCEEDED", "Listeners ran late")],
    ["the cluster answered 500", problem(500, "INTERNAL", "It broke")],
    [
      "lost its connection after it left",
      () => Promise.reject(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } })),
    ],
  ])("say once that a job update that %s may have applied", async (_about, answer) => {
    const { commands } = retryOver([TOPOLOGY, OPEN, { route: JOB.route, answer }])

    const error: unknown = await commands?.retryIncident?.(IncidentId("7")).catch((e: unknown) => e)
    const { message } = error as Error

    expect(error).toMatchObject({ mayHaveApplied: true })
    expect(message.split(MAY_HAVE_APPLIED)).toHaveLength(2)
    expect(message.endsWith(MAY_HAVE_APPLIED)).toBe(true)
  })

  test("say an incident the search showed open but the cluster resolved already, past its job", async () => {
    const { camunda, commands } = retryOver([
      TOPOLOGY,
      OPEN,
      JOB,
      {
        route: RESOLUTION.route,
        answer: problem(404, "NOT_FOUND", "Expected to resolve incident with key '7'"),
      },
    ])

    await expect(commands?.retryIncident?.(IncidentId("7"))).rejects.toMatchObject({
      failure: "rejected",
      message: expect.stringContaining("Incident 7 was resolved already") as unknown,
      hint: expect.not.stringContaining("Retry") as unknown,
    })
    expect(camunda.requests.map(({ route }) => route)).toContain(RESOLUTION.route)
  })
})

describe("an operation reference", () => {
  test.each([
    ["the largest of 53 bits", [0xffffffff, 0xffffffff], Number.MAX_SAFE_INTEGER],
    ["at least 1", [0, 0], 1],
    ["the high word's top 21 bits above the low word", [2048, 5], 2 ** 32 + 5],
    ["the high word's low 11 bits dropped", [2047, 7], 7],
  ])("is %s", (_about, [high = 0, low = 0], reference) => {
    const references = new OperationReferences((words) => words.fill(high, 0, 1).fill(low, 1))

    expect(references.mint()).toBe(reference)
  })

  test("is random by default, a safe integer of at least 1", () => {
    const minted = [1, 2, 3].map(() => new OperationReferences().mint())

    expect(minted.every((reference) => Number.isSafeInteger(reference) && reference >= 1)).toBe(
      true,
    )
    expect(new Set(minted).size).toBe(3)
  })
})
