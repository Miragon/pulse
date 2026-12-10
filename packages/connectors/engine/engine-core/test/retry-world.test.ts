import { afterEach, describe, expect, test, vi } from "vitest"
import {
  ConformanceKit,
  WORLD_COMMAND_INSTANCES,
  WORLD_RETRY_INSTANCES,
  type CommandWorld,
  type IncidentRetryWorld,
} from "../src/testing/index.js"
import { CommandHarnesses } from "./support/command-harnesses.js"

afterEach(() => {
  vi.useRealTimers()
})

function retryPartOf({ instanceIds, unknown }: CommandWorld): IncidentRetryWorld {
  return {
    instanceIds: {
      "CMD-RETRY": instanceIds["CMD-RETRY"],
      "CMD-TWICE": instanceIds["CMD-TWICE"],
      "CMD-KEEP": instanceIds["CMD-KEEP"],
    },
    unknown: { incidentId: unknown.incidentId },
  }
}

describe("the retry part of the command world", () => {
  test("is the command world's first three instances, which fail at the same task", () => {
    expect(WORLD_RETRY_INSTANCES.map(({ businessKey }) => businessKey)).toEqual([
      "CMD-RETRY",
      "CMD-TWICE",
      "CMD-KEEP",
    ])
    expect(WORLD_COMMAND_INSTANCES.slice(0, 3)).toEqual(WORLD_RETRY_INSTANCES)
  })

  test("is all the retry laws read: they pass on a world that holds it alone", async () => {
    const { runtime, commands, world: whole } = CommandHarnesses.conforming()
    const world = retryPartOf(whole)
    const retried: string[] = []
    const names: string[] = []
    const failed: string[] = []
    const bodies: (() => Promise<void>)[] = []
    new ConformanceKit((name, body) => {
      names.push(name)
      bodies.push(() =>
        body().catch((error: unknown) => void failed.push(`${name}: ${String(error)}`)),
      )
    }).registerIncidentRetryLaws(() =>
      Promise.resolve({
        runtime,
        commands: {
          retryIncident: (incidentId) => {
            retried.push(incidentId)
            return commands.retryIncident(incidentId)
          },
        },
        world,
      }),
    )
    for (const body of bodies) {
      await body()
    }

    expect(names).toEqual(
      ConformanceKit.incidentRetryLaws().map(({ name }) => `conformance: ${name}`),
    )
    expect(failed).toEqual([])
    expect(retried).toHaveLength(4)
  })
})
