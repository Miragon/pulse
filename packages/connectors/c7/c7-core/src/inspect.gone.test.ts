import { describe, expect, it } from "vitest"
import { historicScopeVariables, isGone, loadInstance } from "./inspect.js"
import { endedInHistory } from "./snapshot.js"
import { fakeFailure, fakePort } from "./testing/fake-port.js"
import { historyDto, P } from "./testing/fixture.js"
import { approveRoutes } from "./testing/inspect-routes.js"

// The rules a surface reads an instance that ended by, beside `loadInstance` (#574): the cockpit's
// instance view reads them over its own client after the last task completed the instance.

describe("isGone", () => {
  it.each([
    ["a missing resource", { status: 404, engineType: "InvalidRequestException" }],
    ["variables of an instance that ended", { status: 500, engineType: "NullValueException" }],
  ])("is true for %s", (_kind, failure) => {
    expect(isGone(failure)).toBe(true)
  })

  it.each([
    ["no engine answer", undefined],
    ["a wrong REST root", { status: 404, engineType: "NotFoundException" }],
    ["a 404 without an engine answer", { status: 404 }],
    ["an unreadable query value", { status: 404, engineType: "QueryParamException" }],
    ["another engine failure", { status: 500, engineType: "ProcessEngineException" }],
    ["a 500 without an exception type", { status: 500 }],
    ["a refused value", { status: 400, engineType: "NullValueException" }],
  ])("is false for %s", (_kind, failure) => {
    expect(isGone(failure)).toBe(false)
  })
})

describe("endedInHistory", () => {
  it.each(["COMPLETED", "EXTERNALLY_TERMINATED", "INTERNALLY_TERMINATED"])(
    "is true for a history record whose state is %s",
    (state) => {
      expect(endedInHistory({ ...historyDto, state })).toBe(true)
    },
  )

  it("reads a record that names no state as COMPLETED, the state the view shows", () => {
    expect(endedInHistory({ id: P })).toBe(true)
  })

  it.each(["ACTIVE", "SUSPENDED"])("is false for a record that still runs: %s", (state) => {
    expect(endedInHistory({ ...historyDto, state })).toBe(false)
  })

  it.each([
    ["no record", undefined],
    ["a null answer", null],
    ["an answer that is no record", "COMPLETED"],
  ])("is false for %s", (_kind, history) => {
    expect(endedInHistory(history)).toBe(false)
  })

  it("is the rule of the view's state: a record that still runs shows its state, never ended", async () => {
    const running = { ...historyDto, state: "ACTIVE" }
    const port = fakePort({
      ...approveRoutes(),
      getProcessInstance: () => {
        throw fakeFailure(404, "InvalidRequestException")
      },
      getHistoricProcessInstance: () => running,
      getHistoricVariableInstances: () => [],
    })

    const view = await loadInstance(port, P, { variables: true, history: false, stacktrace: false })

    expect(view.state).toBe("ACTIVE")
    expect(endedInHistory(running)).toBe(false)
  })
})

describe("historicScopeVariables", () => {
  it("reads every page of its process scope's historic variables raw and keeps that scope's", async () => {
    const own = (index: number) => ({
      name: `v${String(index).padStart(3, "0")}`,
      type: "Integer",
      value: index,
      activityInstanceId: P,
    })
    const firstPage = Array.from({ length: 500 }, (_, index) => own(index))
    const port = fakePort({
      getHistoricVariableInstances: (input) =>
        input.query.firstResult === "0"
          ? firstPage
          : [
              own(500),
              { name: "local", type: "String", value: "x", activityInstanceId: "task:1" },
              {
                name: "order",
                type: "Object",
                value: "{}",
                valueInfo: { objectTypeName: "Order" },
                activityInstanceId: P,
              },
            ],
    })

    const variables = await historicScopeVariables(port, P)

    expect(Object.keys(variables)).toHaveLength(502)
    expect(variables.v000).toEqual({ type: "Integer", value: 0, valueInfo: undefined })
    expect(variables.v500).toEqual({ type: "Integer", value: 500, valueInfo: undefined })
    expect(variables.order).toEqual({
      type: "Object",
      value: "{}",
      valueInfo: { objectTypeName: "Order" },
    })
    expect(variables).not.toHaveProperty("local")
    // The query names the process scope, so a sub-scope's rows never page through.
    const scope = { processInstanceId: P, activityInstanceIdIn: P, deserializeValues: "false" }
    expect(port.calls.map((call) => call.input.query)).toEqual([
      { ...scope, firstResult: "0", maxResults: "500" },
      { ...scope, firstResult: "500", maxResults: "500" },
    ])
  })
})
