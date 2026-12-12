import { describe, expect, test } from "vitest"
import type { InstanceDetail, ProcessRuntime, Variable } from "../src/index.js"
import {
  COMMAND_CASE,
  PatchedCommands,
  PatchedRuntime,
  WORLD_VARIABLE_INSTANCES,
  type CommandHarness,
} from "../src/testing/index.js"
import { CommandHarnesses } from "./support/command-harnesses.js"

const BEYOND_2_53 = "9007199254740993"

type Reread = (ledger: Variable) => Variable

function endedLedgerRereadAs(reread: Reread): CommandHarness {
  const harness = CommandHarnesses.conforming()
  const runtime: ProcessRuntime = harness.runtime
  const detailOf = async (instanceId: Parameters<ProcessRuntime["getInstanceDetail"]>[0]) => {
    const detail: InstanceDetail | undefined = await runtime.getInstanceDetail(instanceId)
    if (detail === undefined || detail.instance.state === "running") return detail
    const variables = detail.variables.map((variable) =>
      variable.name === "ledger" ? reread(variable) : variable,
    )
    return { ...detail, variables }
  }
  return { ...harness, runtime: new PatchedRuntime(runtime, { getInstanceDetail: detailOf }) }
}

describe("the ended instance of the command world, holding a Long beyond 2^53 (#919)", () => {
  test("starts with a Long beyond 2^53, which the fake reads whole", async () => {
    const harness = CommandHarnesses.conforming()
    const detail = await harness.runtime.getInstanceDetail(harness.world.instanceIds["CMD-ENDED"])

    expect(WORLD_VARIABLE_INSTANCES[1]?.variables).toStrictEqual({
      route: "express",
      ledger: { long: BEYOND_2_53 },
    })
    expect(detail?.instance.state).toBe("completed")
    expect(detail?.variables.find(({ name }) => name === "ledger")).toStrictEqual({
      name: "ledger",
      scope: { kind: "instance" },
      truncated: false,
      valueJson: BEYOND_2_53,
      type: "Long",
      kind: "integer",
    })
  })

  test.each<[string, Reread]>([
    [
      "as the string of its digits",
      (ledger) => ({ ...ledger, valueJson: JSON.stringify(ledger.valueJson), kind: "string" }),
    ],
    ["quoted, of kind integer", (ledger) => ({ ...ledger, valueJson: `"${ledger.valueJson}"` })],
    ["through a double", (ledger) => ({ ...ledger, valueJson: String(Number(ledger.valueJson)) })],
    ["without it", (ledger) => ({ ...ledger, name: "other" })],
  ])("fails only the law of its read where a runtime reads it %s", async (_how, reread) => {
    expect(await CommandHarnesses.failingCases(endedLedgerRereadAs(reread))).toEqual([
      COMMAND_CASE.variableEndedLossless,
    ])
  })

  test("fails the law of its read and the refusals' where a change of it is let through", async () => {
    const harness = CommandHarnesses.conforming()
    const letThrough: CommandHarness = {
      ...harness,
      commands: new PatchedCommands(harness.commands, { setVariable: () => Promise.resolve() }),
    }

    expect(await CommandHarnesses.failingCases(letThrough)).toEqual(
      [
        COMMAND_CASE.variableReadsBack,
        COMMAND_CASE.variableLossless,
        COMMAND_CASE.variableEndedLossless,
        COMMAND_CASE.variableRejected,
      ].sort(),
    )
  })
})
