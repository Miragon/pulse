import { afterEach, describe, expect, test, vi } from "vitest"
import {
  ConformanceKit,
  VARIABLE_CHANGE_CASE,
  WORLD_COMMAND_INSTANCES,
  WORLD_RETRY_INSTANCES,
  WORLD_VARIABLE_INSTANCES,
  type CommandWorld,
  type VariableChangeWorld,
} from "../src/testing/index.js"
import { CommandHarnesses } from "./support/command-harnesses.js"

afterEach(() => {
  vi.useRealTimers()
})

function variablePartOf({ instanceIds, unknown }: CommandWorld): VariableChangeWorld {
  return {
    instanceIds: { "CMD-EDIT": instanceIds["CMD-EDIT"], "CMD-ENDED": instanceIds["CMD-ENDED"] },
    unknown: { instanceId: unknown.instanceId },
  }
}

describe("the variable part of the command world", () => {
  test("is the two instances after the retry part: one that waits, one that ended", () => {
    const after = WORLD_RETRY_INSTANCES.length

    expect(WORLD_VARIABLE_INSTANCES.map(({ businessKey }) => businessKey)).toEqual([
      "CMD-EDIT",
      "CMD-ENDED",
    ])
    expect(WORLD_COMMAND_INSTANCES.slice(after, after + 2)).toEqual(WORLD_VARIABLE_INSTANCES)
  })

  test("is all the variable laws read: they pass on a world that holds it alone", async () => {
    const { runtime, commands, world: whole } = CommandHarnesses.conforming()
    const changed: string[] = []
    const names: string[] = []
    const failed: string[] = []
    const bodies: (() => Promise<void>)[] = []
    new ConformanceKit((name, body) => {
      names.push(name)
      bodies.push(() =>
        body().catch((error: unknown) => void failed.push(`${name}: ${String(error)}`)),
      )
    }).registerVariableChangeLaws(() =>
      Promise.resolve({
        runtime,
        commands: {
          setVariable: (instanceId, change) => {
            changed.push(`${instanceId} ${change.name}`)
            return commands.setVariable(instanceId, change)
          },
        },
        world: variablePartOf(whole),
      }),
    )
    for (const body of bodies) {
      await body()
    }

    expect(names).toEqual(
      ConformanceKit.variableChangeLaws().map(({ name }) => `conformance: ${name}`),
    )
    expect(failed).toEqual([])
    expect(changed).toHaveLength(7)
  })

  test("registers the laws a suite names, as the read laws take a subset", () => {
    const names: string[] = []
    const subset = ConformanceKit.variableChangeLaws().filter(
      ({ name }) => name !== VARIABLE_CHANGE_CASE.variableLossless,
    )
    new ConformanceKit((name) => void names.push(name)).registerVariableChangeLaws(
      () => Promise.reject(new Error("no law ran")),
      subset,
    )

    expect(names).toEqual([
      `conformance: ${VARIABLE_CHANGE_CASE.variableReadsBack}`,
      `conformance: ${VARIABLE_CHANGE_CASE.variableEndedLossless}`,
      `conformance: ${VARIABLE_CHANGE_CASE.variableRejected}`,
    ])
  })
})
