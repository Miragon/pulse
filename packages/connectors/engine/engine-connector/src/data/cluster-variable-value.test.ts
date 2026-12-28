/**
 * #919: a cluster keeps no type, so the model tells a number past 2^53 from a string of the same
 * digits by the cluster's JSON text alone, which its reads give beside the value wherever the parse
 * changed it (`valueJson`), nested numbers too, in an instance's variables and in its inspection;
 * written back unchanged through `engine_change_variable`, the cluster keeps the number.
 */

import { describe, expect, it } from "vitest"
import { InstanceId, type InstanceDetail, type Variable } from "@miragon/pulse-engine-core"
import { worldRuntime } from "./cluster-incidents.test-support.js"
import { clusterInspectView } from "./cluster-inspect-view.js"
import { clusterValueOf } from "./cluster-variable-value.js"

const BEYOND_2_53 = "9007199254740993"
const ORDER = `{"orderId":${BEYOND_2_53},"lines":[{"qty":2}]}`

const stored = (name: string, valueJson: string): Variable => ({
  name,
  scope: { kind: "instance" },
  valueJson,
  truncated: false,
})

describe("a cluster's value for the model", () => {
  it.each([false, true])(
    "carries the cluster's JSON beside a number past 2^53 that it reads as a string (whole: %s)",
    (whole) => {
      expect(clusterValueOf(stored("ledger", BEYOND_2_53), whole)).toStrictEqual({
        value: BEYOND_2_53,
        valueJson: BEYOND_2_53,
      })
      expect(clusterValueOf(stored("order", ORDER), whole)).toStrictEqual({
        value: { orderId: BEYOND_2_53, lines: [{ qty: 2 }] },
        valueJson: ORDER,
      })
    },
  )

  it("carries none where the parse reads the value as its JSON holds it", () => {
    expect(clusterValueOf(stored("ref", `"${BEYOND_2_53}"`))).toStrictEqual({ value: BEYOND_2_53 })
    expect(clusterValueOf(stored("amount", "42"))).toStrictEqual({ value: 42 })
    expect(clusterValueOf(stored("text", "no JSON"))).toStrictEqual({ value: "no JSON" })
  })

  it("gives a value nested too deep for the lossless parse as its text", () => {
    const deep = `${"[".repeat(20_000)}${BEYOND_2_53}${"]".repeat(20_000)}`
    expect(clusterValueOf(stored("deep", deep), true)).toStrictEqual({ value: deep })
  })

  it("cuts a value past 2,000 characters as every read, its JSON's start its value", () => {
    const long = `{"orderId":${BEYOND_2_53},"note":"${"n".repeat(2_500)}"}`
    expect(clusterValueOf(stored("order", long))).toStrictEqual({
      value: long.slice(0, 2_000),
      truncated: true,
      valueLength: long.length,
    })
  })
})

describe("a cluster's instance inspected", () => {
  it("gives a variable whose parse changed it as its value with the cluster's JSON, every other as its value", async () => {
    const detail: InstanceDetail | undefined = await worldRuntime().getInstanceDetail(
      InstanceId("fake-ORD-1002"),
    )
    if (detail === undefined) throw new Error("no fake-ORD-1002 in the kit's world")
    const variables = [stored("ledger", BEYOND_2_53), stored("ref", `"${BEYOND_2_53}"`)]
    const view = clusterInspectView(
      { ...detail, variables },
      { variables: true, history: false, stacktrace: false },
    )

    expect(view.variables).toStrictEqual({
      ledger: { value: BEYOND_2_53, valueJson: BEYOND_2_53 },
      ref: BEYOND_2_53,
    })
  })
})
