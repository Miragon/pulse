import { afterEach, describe, expect, it } from "vitest"
import {
  approveRoutes,
  historyDto,
  P,
  type Route,
  runtimeDto,
} from "@miragon/pulse-c7-core/testing"
import { InstanceId } from "@miragon/pulse-engine-core"
import {
  clientFor,
  type FakeReply,
  type RecordedRequest,
} from "../../tools/test-support/fake-engine.js"
import { c7RuntimeOf } from "../engine/engine-runtime.js"
import { engineWith, fixtureEngine, stopFakeEngines } from "./composites.test-support.js"

/**
 * #919 on the server's own wire: the SDK reads an integer beyond 2^53 as the string of its digits,
 * and the engine contract's detail still reads a Long of it as the engine holds it, every digit an
 * integer of type Long, beside a String of the same digits, as the C7 adapter reads both: the typed
 * rows of a running instance, and the variable map of a suspended or ended one or of a running one
 * whose typed read failed.
 */

afterEach(stopFakeEngines)

const BEYOND_2_53 = "9007199254740993"

const VALUES = [
  ["ledger", "Long", BEYOND_2_53],
  ["ref", "String", `"${BEYOND_2_53}"`],
] as const

const fields = (type: string, value: string) => `"type":"${type}","value":${value},"valueInfo":{}`
const rows = (scope: string) =>
  `[${VALUES.map(
    ([name, type, value]) =>
      `{"name":"${name}",${fields(type, value)},"activityInstanceId":"${P}"${scope}}`,
  ).join(",")}]`

/** An answer's JSON as the engine writes it, its digits whole. */
const raw = (text: string): FakeReply => ({
  body: text,
  contentType: "application/json;charset=UTF-8",
})

const READS: Readonly<Record<string, FakeReply>> = {
  "/variable-instance": raw(rows(`,"processInstanceId":"${P}"`)),
  [`/process-instance/${P}/variables`]: raw(
    `{${VALUES.map(([name, type, value]) => `"${name}":{${fields(type, value)}}`).join(",")}}`,
  ),
  "/history/variable-instance": raw(rows("")),
}

const FAILED: FakeReply = { status: 500, body: { type: "ProcessEngineException", message: "boom" } }

const PATHS: readonly [string, Readonly<Record<string, Route>>, FakeReply | undefined][] = [
  ["a running instance's typed rows", {}, undefined],
  [
    "a suspended instance's map",
    { getProcessInstance: () => ({ ...runtimeDto, suspended: true }) },
    undefined,
  ],
  [
    "an ended instance's map, from its history",
    {
      getProcessInstance: () => undefined,
      getHistoricProcessInstance: () => ({ ...historyDto, state: "COMPLETED" }),
    },
    undefined,
  ],
  ["the map of a running instance whose typed read failed", {}, FAILED],
]

describe("the server's engine contract reads a Long beyond 2^53", () => {
  it.each(PATHS)("as the engine holds it in %s", async (_path, routes, typedRead) => {
    const fixture = fixtureEngine({ ...approveRoutes(), ...routes })
    const engine = await engineWith({}, (request: RecordedRequest) =>
      request.path === "/variable-instance" && typedRead !== undefined
        ? typedRead
        : (READS[request.path] ?? fixture(request)),
    )

    const detail = await c7RuntimeOf(clientFor(engine)).getInstanceDetail(InstanceId(P))

    expect(detail?.variables).toStrictEqual([
      {
        name: "ledger",
        scope: { kind: "instance" },
        valueJson: BEYOND_2_53,
        truncated: false,
        kind: "integer",
        type: "Long",
      },
      {
        name: "ref",
        scope: { kind: "instance" },
        valueJson: `"${BEYOND_2_53}"`,
        truncated: false,
        kind: "string",
        type: "String",
      },
    ])
  })
})
