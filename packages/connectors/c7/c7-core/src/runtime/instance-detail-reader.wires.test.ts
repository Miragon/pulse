import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { parseExact } from "../raw-json.js"
import { fakeFailure, fakePort, type Route } from "../testing/fake-port.js"
import { historyDto, P, runtimeDto } from "../testing/fixture.js"
import { approveRoutes } from "../testing/inspect-routes.js"
import { InstanceDetailReader } from "./instance-detail-reader.js"

/**
 * #919: one engine answer reads as the same variables whatever form the wire hands an integer
 * beyond 2^53 in: the MCP server's SDK wire the string of its digits, the CLI's a BigInt, the C7
 * adapter's raw JSON. A Long holds such a number, a String the same digits, a Long a small one;
 * each keeps its JSON, kind and type on every path a detail takes its variables from: the typed
 * rows of a running instance, and the inspection's map of a suspended or ended one or of a running
 * one whose typed read failed. On that map too each variable takes its kind from its engine type,
 * as the typed rows always gave it: a null Integer reads `integer`, a null String `string` and a
 * Double of a whole value `decimal`, never the kind of their JSON alone.
 */

const BEYOND_2_53 = "9007199254740993"

/** What `JSON.parse` hands a reviver beside a primitive: its text as written. */
interface Source {
  readonly source?: string
}

type Reviver = (key: string, value: unknown, context: Source) => unknown
const parseWith = JSON.parse as (text: string, reviver: Reviver) => unknown

/** `JSON.parse` of `text`, each integer beyond 2^53 as `exact` makes it of its digits. */
function parsedAs(exact: (digits: string) => unknown) {
  return (text: string): unknown =>
    parseWith(text, (_key, value, { source }) =>
      typeof value === "number" && !Number.isSafeInteger(value) && source !== undefined
        ? exact(source)
        : value,
    )
}

const WIRES: readonly [string, (text: string) => unknown][] = [
  ["the server's SDK wire, the digits in a string", parsedAs((digits) => digits)],
  ["the CLI's wire, a BigInt", parsedAs((digits) => BigInt(digits))],
  ["the C7 adapter's wire, raw JSON", parseExact],
]

/**
 * Each variable by name: its type, its value as the engine's JSON writes it, and the JSON and kind
 * it reads with.
 */
const VALUES = [
  ["count", "Integer", "null", "null", "integer"],
  ["ledger", "Long", BEYOND_2_53, BEYOND_2_53, "integer"],
  ["note", "String", "null", "null", "string"],
  ["rate", "Double", "2.0", "2", "decimal"],
  ["ref", "String", `"${BEYOND_2_53}"`, `"${BEYOND_2_53}"`, "string"],
  ["small", "Long", "42", "42", "integer"],
] as const

const typedRows = `[${VALUES.map(
  ([name, type, value]) =>
    `{"name":"${name}","type":"${type}","value":${value},"valueInfo":{},` +
    `"activityInstanceId":"${P}","processInstanceId":"${P}"}`,
).join(",")}]`
const scopeMap = `{${VALUES.map(
  ([name, type, value]) => `"${name}":{"type":"${type}","value":${value},"valueInfo":{}}`,
).join(",")}}`
const historicRows = `[${VALUES.map(
  ([name, type, value]) =>
    `{"name":"${name}","type":"${type}","value":${value},"valueInfo":{},"activityInstanceId":"${P}"}`,
).join(",")}]`

const EXPECTED = VALUES.map(([name, type, , valueJson, kind]) => ({
  name,
  scope: { kind: "instance" },
  truncated: false,
  valueJson,
  kind,
  type,
}))

const missing: Route = () => {
  throw fakeFailure(404, "InvalidRequestException")
}

/** The routes of the instance in each state its detail reads, over `parse`'s wire. */
function pathsOver(parse: (text: string) => unknown): [string, Record<string, Route>][] {
  const answers: Record<string, Route> = {
    getVariableInstances: () => parse(typedRows),
    getProcessInstanceVariables: () => parse(scopeMap),
    getHistoricVariableInstances: () => parse(historicRows),
  }
  return [
    ["a running instance's typed rows", answers],
    [
      "a suspended instance's map",
      { ...answers, getProcessInstance: () => ({ ...runtimeDto, suspended: true }) },
    ],
    [
      "an ended instance's map, from its history",
      {
        ...answers,
        getProcessInstance: missing,
        getHistoricProcessInstance: () => ({ ...historyDto, state: "COMPLETED" }),
      },
    ],
    [
      "the map of a running instance whose typed read failed",
      {
        ...answers,
        getVariableInstances: () => {
          throw fakeFailure(500, "ProcessEngineException")
        },
      },
    ],
  ]
}

describe("an instance's variables over every wire", () => {
  for (const [wire, parse] of WIRES) {
    it.each(pathsOver(parse))(
      `read as the engine holds them on ${wire}: %s`,
      async (_path, routes) => {
        const reader = new InstanceDetailReader(fakePort({ ...approveRoutes(), ...routes }))

        expect((await reader.read(InstanceId(P)))?.variables).toStrictEqual(EXPECTED)
      },
    )
  }

  it("reads each path in the state it names", async () => {
    const states = await Promise.all(
      pathsOver(parseExact).map(async ([, routes]) => {
        const reader = new InstanceDetailReader(fakePort({ ...approveRoutes(), ...routes }))
        return (await reader.read(InstanceId(P)))?.instance.state
      }),
    )

    expect(states).toStrictEqual(["running", "suspended", "completed", "running"])
  })
})
