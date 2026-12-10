import { BpmnProcessId, ElementId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseList, ScreenJson, type CauseIncident } from "../../src/builder/index.js"
import { Causes } from "./support/causes.js"

const CAUSE = {
  elementId: ElementId("charge"),
  type: "failedJob",
  signature: "card declined for order <n>",
}

function ofDeletedVersion(n: number, minutesAgo: number): CauseIncident {
  const { definition, ...incident } = Causes.incident(n, { minutesAgo })
  const { id, bpmnProcessId, tenantId } = definition
  return { ...incident, definition: { id, bpmnProcessId, tenantId } }
}

describe("an incident whose version the engine no longer answers", () => {
  test("counts, groups and lists as any other, its version left out", () => {
    const data = Causes.data(
      {
        definitions: [Causes.summary("order", 2)],
        items: [ofDeletedVersion(1, 5), Causes.incident(2, { minutesAgo: 90 })],
      },
      Causes.request({ filter: CAUSE }),
    )

    expect(data.read).toMatchObject({ incidents: 2, complete: true })
    expect(data.processes).toMatchObject([{ bpmnProcessId: "order", incidents: 2, read: 2 }])
    expect(data.groups).toMatchObject([{ count: 2, lastHour: 1 }])
    expect(data.groups?.[0]?.newest).toStrictEqual({
      incidentId: "inc-0001",
      instanceId: "pi-0001",
      definitionId: "order:3",
      createdAt: Causes.at(5),
    })
    expect(data.cause?.rows.map(({ definition }) => definition)).toStrictEqual([
      { id: "order:3", bpmnProcessId: "order" },
      { id: "order:3", bpmnProcessId: "order", version: 3 },
    ])
  })

  test("heads a process the list lacks, at least its incidents read", () => {
    const data = Causes.data({ items: [ofDeletedVersion(1, 5)] })

    expect(data.processes).toStrictEqual([
      {
        bpmnProcessId: "order",
        incidents: 1,
        incidentsAtLeast: true,
        unlisted: true,
        read: 1,
        lastHour: 1,
        moreCauses: 0,
      },
    ])
  })
})

describe("an engine that lists no process to the reader", () => {
  test("holds no count, no group and no cause, and says why", () => {
    const facts = Causes.facts(
      {},
      Causes.request({
        filter: { bpmnProcessId: BpmnProcessId("order"), ...CAUSE },
        unread: ["noProcessListed"],
      }),
    )

    const data = ScreenJson.causeList(CauseList.of({ ...facts, atElement: { count: 0 } }))

    expect(data).toMatchObject({
      read: { incidents: 0, complete: true, olderBefore: null },
      totals: null,
      processes: null,
      groups: null,
      types: null,
      unread: ["noProcessListed"],
    })
    expect(data).not.toHaveProperty("cause")
  })
})
