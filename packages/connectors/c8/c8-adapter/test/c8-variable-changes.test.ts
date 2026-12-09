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
const RUNNING = {
  route: "GET /process-instances/200",
  answer: {
    processInstanceKey: "200",
    processDefinitionKey: "100",
    processDefinitionId: "pulse-order",
    processDefinitionVersion: 2,
    state: "ACTIVE",
    hasIncident: false,
    startDate: "2026-12-08T10:00:00.000Z",
  },
}
const PUT = "PUT /element-instances/200/variables"
const BEYOND_2_53 = "9007199254740993"

function changeOver(answer: unknown) {
  const camunda = fakeCamundaRest([TOPOLOGY, RUNNING, { route: PUT, answer }])
  const references = new OperationReferences((words) => words.fill(0, 0, 1).fill(9, 1))
  const commands = new C8Adapter(camunda.send, () => Date.now(), references).commands(WRITES)
  const change = commands?.setVariable?.(InstanceId("200"), {
    name: "ledger",
    valueJson: BEYOND_2_53,
  })
  return { camunda, change }
}

describe("the C8 adapter's variable change on a connection that writes", () => {
  test("sets the variable in the instance's own scope over the wire, every digit and the minted reference", async () => {
    const { camunda, change } = changeOver(new Response(null, { status: 204 }))

    await expect(change).resolves.toBeUndefined()
    expect(camunda.requests.map(({ route }) => route)).toEqual([
      "GET /topology",
      "GET /process-instances/200",
      PUT,
    ])
    expect(camunda.requests.at(-1)?.body).toBe(
      `{"variables":{"ledger":${BEYOND_2_53}},"local":true,"operationReference":9}`,
    )
  })

  test("says a change the cluster answered 504 may have applied, and names the grant of a 403", async () => {
    const late = changeOver(problem(504, "DEADLINE_EXCEEDED", "Listeners ran late")).change
    const refused = changeOver(problem(403, "FORBIDDEN", "Unauthorized to perform")).change

    await expect(late).rejects.toMatchObject({ failure: "engineFailure", mayHaveApplied: true })
    await expect(refused).rejects.toMatchObject({
      failure: "forbidden",
      mayHaveApplied: false,
      hint: expect.stringContaining("UPDATE_PROCESS_INSTANCE") as unknown,
    })
  })
})
