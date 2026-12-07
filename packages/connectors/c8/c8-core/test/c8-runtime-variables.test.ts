import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { C8WordsOf } from "../src/c8-failures.js"
import { C8Runtime } from "../src/c8-runtime.js"
import {
  FakeCamundaRest,
  page,
  pagedByCursor,
  problem,
  type RestRoute,
  TOPOLOGY,
} from "./support/fake-transport.js"
import { instance } from "./support/rows.js"

const SEARCH = "POST /variables/search"
const WHOLE = "POST /variables/search?truncateValues=false"
const INSTANCE = { route: "GET /process-instances/200", answer: instance("200") }
const MISSING = problem(404, "NOT_FOUND", "Nothing has this key.")
const LONG_NOTE = JSON.stringify("n".repeat(12_000))
const PREVIEW = LONG_NOTE.slice(0, 8_191)
const IN_ITS_OWN_WORDS: C8WordsOf = (error, kind) => ({ message: `${kind}: ${String(error)}` })

function variable(name: string, value: string, truncated = false) {
  return { name, value, isTruncated: truncated, scopeKey: "200", processInstanceKey: "200" }
}

function runtimeWith(routes: readonly RestRoute[]) {
  const camunda = new FakeCamundaRest([TOPOLOGY, ...routes])
  return { camunda, runtime: C8Runtime.over(camunda, { wordsOf: IN_ITS_OWN_WORDS }) }
}

describe("an instance's own variables on the C8 runtime", () => {
  test("are its scope's, by name, each as the cluster stores it, a long value as its cut preview", async () => {
    const { camunda, runtime } = runtimeWith([
      INSTANCE,
      {
        route: SEARCH,
        answer: page([variable("route", '"review"'), variable("note", PREVIEW, true)]),
      },
    ])

    const variables = await runtime.getInstanceVariables(InstanceId("200"))

    expect(variables).toStrictEqual([
      {
        name: "note",
        scope: { kind: "instance" },
        valueJson: PREVIEW,
        truncated: true,
        kind: "string",
      },
      {
        name: "route",
        scope: { kind: "instance" },
        valueJson: '"review"',
        truncated: false,
        kind: "string",
      },
    ])
    expect(camunda.bodiesOf(SEARCH)).toStrictEqual([
      { filter: { scopeKey: "200" }, page: { limit: 500 } },
    ])
  })

  test("answer one asked for by its name whole, the search told not to cut it", async () => {
    const { camunda, runtime } = runtimeWith([
      INSTANCE,
      { route: WHOLE, answer: page([variable("note", LONG_NOTE)]) },
    ])

    const named = await runtime.getInstanceVariables(InstanceId("200"), "note")

    expect(named).toStrictEqual([
      {
        name: "note",
        scope: { kind: "instance" },
        valueJson: LONG_NOTE,
        truncated: false,
        kind: "string",
      },
    ])
    expect(camunda.bodiesOf(WHOLE)).toStrictEqual([
      { filter: { scopeKey: "200", name: "note" }, page: { limit: 500 } },
    ])
  })

  test("are none for a name the scope lacks, and none to read for an instance the cluster does not know", async () => {
    const { runtime } = runtimeWith([
      { route: "GET /process-instances/200", answer: instance("200") },
      { route: "GET /process-instances/300", answer: MISSING },
      { route: WHOLE, answer: page([]) },
      { route: SEARCH, answer: page([]) },
    ])

    expect(await runtime.getInstanceVariables(InstanceId("200"), "reviewNote")).toStrictEqual([])
    expect(await runtime.getInstanceVariables(InstanceId("300"))).toBeUndefined()
  })

  test("ask nothing for a key that cannot exist", async () => {
    const { camunda, runtime } = runtimeWith([])

    expect(await runtime.getInstanceVariables(InstanceId("ORD-1"), "route")).toBeUndefined()
    expect(camunda.requests.map(({ route }) => route)).toEqual(["GET /topology"])
  })

  test("page through a scope by cursor and fail past the 10,000 variables Pulse reads at once", async () => {
    const rows = Array.from({ length: 10_001 }, (_, index) => variable(`v${String(index)}`, "1"))
    const { runtime } = runtimeWith([INSTANCE, { route: SEARCH, answer: pagedByCursor(rows) }])

    await expect(runtime.getInstanceVariables(InstanceId("200"))).rejects.toMatchObject({
      name: "RuntimeError",
      failure: "unexpectedResponse",
    })
  })

  test("fail with the kind of the cluster's answer", async () => {
    const { runtime } = runtimeWith([
      INSTANCE,
      { route: WHOLE, answer: problem(400, "INVALID_ARGUMENT", "truncateValues is unknown") },
    ])

    await expect(runtime.getInstanceVariables(InstanceId("200"), "note")).rejects.toMatchObject({
      name: "RuntimeError",
      failure: "engineFailure",
    })
  })
})
