import { describe, expect, it } from "vitest"
import type { OperationInput } from "../port.js"
import { fakePort } from "../testing/fake-port.js"
import { RunningFinder } from "./running-finder.js"

const ORDER = { id: "order:1:d1", key: "order", version: 1, name: "Order", tenantId: null }
const LABEL = { id: "label:2:d2", key: "label", version: 2, tenantId: "acme" }

const RUNNING = [
  { id: "pi-1", definitionId: ORDER.id, businessKey: "ORD-1", suspended: false },
  { id: "pi-2", definitionId: LABEL.id, businessKey: "ORD-1", suspended: true },
]

/** The runtime's answer to a query of instances, as the engine filters it. */
function instances({ query }: OperationInput): unknown[] {
  if (query.subProcessInstance === "pi-2") return [{ id: "pi-1", definitionId: ORDER.id }]
  if (query.rootProcessInstances === "true") {
    const ids = String(query.processInstanceIds).split(",")
    return RUNNING.filter((row) => ids.includes(row.id) && row.id !== "pi-2")
  }
  if (query.withIncident === "true") return RUNNING.filter((row) => row.id === "pi-2")
  if (query.businessKey !== undefined) {
    return RUNNING.filter((row) => row.businessKey === query.businessKey)
  }
  return RUNNING.filter((row) => row.id === query.processInstanceIds)
}

function finderOver() {
  const port = fakePort({
    getProcessInstances: instances,
    getProcessDefinitions: () => [ORDER, LABEL],
  })
  return { port, finder: new RunningFinder(port) }
}

describe("the running instances a search finds in the runtime", () => {
  it("finds them by business key with their versions, their incidents and their callers", async () => {
    const { finder } = finderOver()

    const found = await finder.find("ORD-1", 20)

    expect(found).toStrictEqual({
      byId: [],
      byBusinessKey: [
        {
          id: "pi-1",
          definition: {
            id: "order:1:d1",
            bpmnProcessId: "order",
            tenantId: null,
            version: 1,
            name: "Order",
          },
          state: "running",
          hasIncident: false,
          businessKey: "ORD-1",
        },
        {
          id: "pi-2",
          definition: { id: "label:2:d2", bpmnProcessId: "label", tenantId: "acme", version: 2 },
          state: "suspended",
          hasIncident: true,
          businessKey: "ORD-1",
          parentInstanceId: "pi-1",
        },
      ],
      cut: false,
    })
  })

  it("finds one by its id, and says where more have the key than it lists", async () => {
    const { finder } = finderOver()

    const byId = await finder.find("pi-1", 20)
    const cut = await finder.find("ORD-1", 1)

    expect(byId.byId.map((instance) => instance.id)).toStrictEqual(["pi-1"])
    expect(cut.byBusinessKey.map((instance) => instance.id)).toStrictEqual(["pi-1"])
    expect(cut.cut).toBe(true)
  })

  it("never sends a text that can be no engine id as an id, and reads nothing more for no hit", async () => {
    const { port, finder } = finderOver()

    const found = await finder.find("ORD 7,8", 20)

    expect(found).toStrictEqual({ byId: [], byBusinessKey: [], cut: false })
    expect(port.calls.map(({ operationId, input }) => [operationId, input.query])).toStrictEqual([
      ["getProcessInstances", { businessKey: "ORD 7,8", firstResult: "0", maxResults: "21" }],
    ])
  })
})
