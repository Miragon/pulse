import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { page, pagedByCursor } from "../../support/fake-transport.js"
import { aloneWaiting, detailWith } from "../../support/instance-tree.js"
import { element, incident, variable } from "../../support/rows.js"

const WHOLE = { path: false, incidents: false, waitStates: false, variables: false }

const TEN_THOUSAND_ROWS = { timeout: 15_000 }

const REVIEW = element("10", "Review", "USER_TASK", { processInstanceKey: "1" })

const REVIEW_TASK = page([{ userTaskKey: "11", elementInstanceKey: "10" }])

describe("each list of an instance's detail says on its own whether it was cut", () => {
  test("its incidents, where the cluster holds more open ones than the 200 it lists", async () => {
    const listed = Array.from({ length: 200 }, (_, index) =>
      incident(String(500 + index), { processInstanceKey: "1", elementInstanceKey: "10" }),
    )
    const { reader } = detailWith(
      aloneWaiting({
        active: [REVIEW],
        tasks: REVIEW_TASK,
        incidents: page(listed, { totalItems: 201 }),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.incidents).toHaveLength(200)
    expect(detail?.truncated).toEqual({ ...WHOLE, incidents: true })
  })

  test(
    "its wait states, where the cluster holds more open user tasks than it reads",
    TEN_THOUSAND_ROWS,
    async () => {
      const tasks = Array.from({ length: 10_001 }, (_, index) => ({
        userTaskKey: String(1000 + index),
        elementInstanceKey: "10",
      }))
      const { reader } = detailWith(aloneWaiting({ active: [REVIEW], tasks: pagedByCursor(tasks) }))

      const detail = await reader.read(InstanceId("1"))

      expect(detail?.truncated).toEqual({ ...WHOLE, waitStates: true })
    },
  )

  test("its variables, where it reads as many as it asks for, and none of the other lists", async () => {
    const variables = Array.from({ length: 1000 }, (_, index) =>
      variable(`v${String(index)}`, "1", { scopeKey: "1", processInstanceKey: "1" }),
    )
    const routes = aloneWaiting({ active: [REVIEW], tasks: REVIEW_TASK }).map((route) =>
      route.route === "POST /variables/search" ? { ...route, answer: page(variables) } : route,
    )
    const { reader } = detailWith(routes)

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.variables).toHaveLength(1000)
    expect(detail?.truncated).toEqual({ ...WHOLE, variables: true })
  })

  test("none, where the cluster holds every list whole", async () => {
    const { reader } = detailWith(aloneWaiting({ active: [REVIEW], tasks: REVIEW_TASK }))

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.truncated).toEqual(WHOLE)
  })
})
