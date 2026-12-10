import { InstanceId } from "@miragon/pulse-engine-core"
import type { EngineConnection } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { OperationReferences } from "../src/commands/operation-references.js"
import { C8Adapter } from "../src/index.js"
import { fakeCamundaRest, problem, REST_URL, TOPOLOGY } from "./support/fake-camunda-rest.js"

const WRITES: EngineConnection = {
  endpoint: REST_URL,
  credentials: { kind: "none" },
  readOnly: false,
}
const instance = (keys: object = {}) => ({
  route: "GET /process-instances/200",
  answer: {
    processInstanceKey: "200",
    processDefinitionKey: "100",
    processDefinitionId: "pulse-order",
    processDefinitionVersion: 2,
    state: "ACTIVE",
    hasIncident: true,
    startDate: "2026-12-08T10:00:00.000Z",
    rootProcessInstanceKey: "200",
    ...keys,
  },
})
const POST = "POST /process-instances/200/cancellation"

function cancelOver(answer: unknown, read = instance()) {
  const written = answer === undefined ? [] : [{ route: POST, answer }]
  const camunda = fakeCamundaRest([TOPOLOGY, read, ...written])
  const references = new OperationReferences((words) => words.fill(0, 0, 1).fill(9, 1))
  const commands = new C8Adapter(camunda.send, () => Date.now(), references).commands(WRITES)
  const cancel = commands?.cancelInstance?.(InstanceId("200"), "The order was withdrawn.")
  return { camunda, cancel }
}

describe("the C8 adapter's cancel on a connection that writes", () => {
  test("reads the instance a running root, then cancels it over the wire with the minted reference", async () => {
    const { camunda, cancel } = cancelOver(new Response(null, { status: 204 }))

    await expect(cancel).resolves.toBeUndefined()
    expect(camunda.requests.map(({ route }) => route)).toEqual([
      "GET /topology",
      "GET /process-instances/200",
      POST,
    ])
    expect(camunda.requests.at(-1)?.body).toBe('{"operationReference":9}')
  })

  test("refuses a called instance naming its root, and names the grant of a 403", async () => {
    const called = instance({ parentProcessInstanceKey: "150", rootProcessInstanceKey: "100" })
    const child = cancelOver(undefined, called)
    const refused = cancelOver(problem(403, "FORBIDDEN", "Unauthorized to perform")).cancel

    await expect(child.cancel).rejects.toMatchObject({
      failure: "rejected",
      message: expect.stringContaining("root instance 100") as unknown,
    })
    expect(child.camunda.requests.map(({ route }) => route)).not.toContain(POST)
    await expect(refused).rejects.toMatchObject({
      failure: "forbidden",
      mayHaveApplied: false,
      hint: expect.stringContaining("CANCEL_PROCESS_INSTANCE") as unknown,
    })
  })
})
