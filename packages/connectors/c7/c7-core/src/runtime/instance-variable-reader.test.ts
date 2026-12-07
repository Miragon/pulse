import { InstanceId, RuntimeError } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { fakeFailure, fakePort, type Route } from "../testing/fake-port.js"
import { InstanceVariableReader } from "./instance-variable-reader.js"

const LONG_NOTE = "n".repeat(12_000)
const RUNNING_SCOPE = {
  route: { type: "String", value: "review", valueInfo: {} },
  amount: { type: "Long", value: 42, valueInfo: {} },
  note: { type: "String", value: LONG_NOTE, valueInfo: {} },
  order: { type: "Json", value: '{"lines":2}', valueInfo: {} },
}
const ENDED_ROWS = [
  { name: "route", type: "String", value: "express", activityInstanceId: "p1" },
  { name: "reviewNote", type: "String", value: "local", activityInstanceId: "Review:7" },
]
const GONE = fakeFailure(500, "NullValueException")
const MISSING = fakeFailure(404, "InvalidRequestException")
const RUNNING = { id: "p1", ended: false }

function readerOver(routes: Readonly<Record<string, Route>>) {
  const port = fakePort(routes)
  return { port, reader: new InstanceVariableReader(port) }
}

function failing(error: Error): Route {
  return () => {
    throw error
  }
}

const running = {
  getProcessInstance: () => RUNNING,
  getProcessInstanceVariables: () => RUNNING_SCOPE,
}

const ended = {
  getProcessInstance: failing(MISSING),
  getProcessInstanceVariables: failing(GONE),
  getHistoricProcessInstance: () => ({ id: "p1", state: "COMPLETED" }),
  getHistoricVariableInstances: () => ENDED_ROWS,
}

describe("InstanceVariableReader", () => {
  it("reads a running instance's own scope from the runtime, raw and whole, by name", async () => {
    const { port, reader } = readerOver(running)

    const variables = await reader.read(InstanceId("p1"))

    expect(
      variables?.map(({ name, valueJson, kind, type }) => [name, valueJson, kind, type]),
    ).toEqual([
      ["amount", "42", "integer", "Long"],
      ["note", JSON.stringify(LONG_NOTE), "string", "String"],
      ["order", '{"lines":2}', "json", "Json"],
      ["route", '"review"', "string", "String"],
    ])
    expect(
      variables?.every(({ scope, truncated }) => scope.kind === "instance" && !truncated),
    ).toBe(true)
    expect(port.calls).toStrictEqual([
      { operationId: "getProcessInstance", input: { pathArgs: ["p1"], query: {} } },
      {
        operationId: "getProcessInstanceVariables",
        input: { pathArgs: ["p1"], query: { deserializeValues: "false" } },
      },
    ])
  })

  it("answers a running instance's variable by its name alone, none for a name it lacks", async () => {
    const { port, reader } = readerOver(running)

    const named = await reader.read(InstanceId("p1"), "note")
    const unknown = await reader.read(InstanceId("p1"), "reviewNote")

    expect(named).toStrictEqual([
      {
        name: "note",
        scope: { kind: "instance" },
        valueJson: JSON.stringify(LONG_NOTE),
        truncated: false,
        kind: "string",
        type: "String",
      },
    ])
    expect(unknown).toStrictEqual([])
    expect(port.calls.map(({ operationId }) => operationId)).toEqual([
      "getProcessInstance",
      "getProcessInstanceVariables",
      "getProcessInstance",
      "getProcessInstanceVariables",
    ])
  })

  it.each([
    ["ended", { getProcessInstanceVariables: failing(GONE) }],
    ["is missing from the runtime", { getProcessInstanceVariables: failing(MISSING) }],
    ["ends between the runtime's two answers", { getProcessInstance: () => RUNNING }],
  ])(
    "reads an instance that %s from the history's rows of its process scope",
    async (_case, runtime) => {
      const { port, reader } = readerOver({ ...ended, ...runtime })

      const variables = await reader.read(InstanceId("p1"))

      expect(variables).toStrictEqual([
        {
          name: "route",
          scope: { kind: "instance" },
          valueJson: '"express"',
          truncated: false,
          kind: "string",
          type: "String",
        },
      ])
      expect(port.calls.slice(2).map(({ operationId, input }) => [operationId, input])).toEqual([
        ["getHistoricProcessInstance", { pathArgs: ["p1"], query: {} }],
        [
          "getHistoricVariableInstances",
          {
            pathArgs: [],
            query: {
              processInstanceId: "p1",
              activityInstanceIdIn: "p1",
              variableName: undefined,
              deserializeValues: "false",
              firstResult: "0",
              maxResults: "500",
            },
          },
        ],
      ])
    },
  )

  it("asks the history for an ended instance's variable by its name", async () => {
    const { port, reader } = readerOver({
      ...ended,
      getHistoricVariableInstances: () => ENDED_ROWS.slice(0, 1),
    })

    expect((await reader.read(InstanceId("p1"), "route"))?.map(({ name }) => name)).toEqual([
      "route",
    ])
    expect(port.calls.at(-1)?.input.query).toMatchObject({ variableName: "route" })
  })

  it("has no variables of an instance neither the runtime nor the history knows", async () => {
    const { reader } = readerOver({
      ...ended,
      getHistoricProcessInstance: failing(MISSING),
      getHistoricVariableInstances: () => [],
    })

    expect(await reader.read(InstanceId("p1"))).toBeUndefined()
    expect(await reader.read(InstanceId("p1"), "route")).toBeUndefined()
  })

  it("sends nothing for an id no engine assigns", async () => {
    const { port, reader } = readerOver({})

    expect(await reader.read(InstanceId("../p1"))).toBeUndefined()
    expect(port.calls).toStrictEqual([])
  })

  it.each(["getProcessInstance", "getProcessInstanceVariables"])(
    "fails on another failure of the runtime's %s, a wrong REST root among them, without the history",
    async (operationId) => {
      const wrongRoot = fakeFailure(404)
      const { port, reader } = readerOver({ ...running, [operationId]: failing(wrongRoot) })

      await expect(reader.read(InstanceId("p1"))).rejects.toBe(wrongRoot)
      expect(port.calls).toHaveLength(2)
    },
  )

  it("fails on an answer that is no variable map, naming what it read", async () => {
    const { reader } = readerOver({ ...running, getProcessInstanceVariables: () => ["route"] })

    const failure = await reader.read(InstanceId("p1")).catch((error: unknown) => error)

    expect(RuntimeError.is(failure) && failure.failure).toBe("unexpectedResponse")
    expect(String(failure)).toContain("the variables of the instance is not an object")
  })
})

describe("InstanceVariableReader beside the runtime's instance and the history's variables", () => {
  it("has no variables of an execution that is no instance, though the runtime maps its scope", async () => {
    const local = { subNote: { type: "String", value: "inner", valueInfo: {} } }
    const { port, reader } = readerOver({
      getProcessInstance: failing(MISSING),
      getProcessInstanceVariables: () => ({ ...RUNNING_SCOPE, ...local }),
      getHistoricProcessInstance: failing(MISSING),
      getHistoricVariableInstances: () => [],
    })

    expect(await reader.read(InstanceId("e1"))).toBeUndefined()
    expect(await reader.read(InstanceId("e1"), "subNote")).toBeUndefined()
    expect(port.calls.map(({ operationId }) => operationId)).toEqual(
      Array.from({ length: 2 }, () => [
        "getProcessInstance",
        "getProcessInstanceVariables",
        "getHistoricProcessInstance",
        "getHistoricVariableInstances",
      ]).flat(),
    )
  })

  it("answers none for a name an ended instance lacks where the history holds variables", async () => {
    const { port, reader } = readerOver({
      ...ended,
      getHistoricVariableInstances: ({ query }) =>
        query.processInstanceId === undefined ? ENDED_ROWS.slice(1) : [],
    })

    expect(await reader.read(InstanceId("p1"), "amount")).toStrictEqual([])
    expect(port.calls.at(-1)).toStrictEqual({
      operationId: "getHistoricVariableInstances",
      input: {
        pathArgs: [],
        query: { deserializeValues: "false", firstResult: "0", maxResults: "2" },
      },
    })
  })

  it.each([undefined, "route"])(
    "fails as unsupported for an ended instance where the history holds no variable (name %s)",
    async (name) => {
      const { port, reader } = readerOver({ ...ended, getHistoricVariableInstances: () => [] })

      const failure = await reader.read(InstanceId("p1"), name).catch((error: unknown) => error)

      expect(RuntimeError.is(failure) && failure.failure).toBe("unsupported")
      expect(String(failure)).toContain(
        "the engine's history holds no variable, as at history level ACTIVITY, which records none, so the variables of the ended instance p1 are unknown",
      )
      expect(port.calls).toHaveLength(5)
    },
  )
})
