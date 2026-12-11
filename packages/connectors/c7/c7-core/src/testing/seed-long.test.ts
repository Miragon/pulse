import { WORLD_VARIABLE_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, it } from "vitest"
import type { C7SeedEngine, C7SeedRequest } from "./c7-world.js"
import { start } from "./seed-calls.js"

/** #919: the world's ended instance starts with a Long a double cannot hold, sent digit for digit. */

function endedInstance() {
  const ended = WORLD_VARIABLE_INSTANCES.find(({ businessKey }) => businessKey === "CMD-ENDED")
  if (ended === undefined) throw new Error("the command world has no CMD-ENDED")
  return ended
}

function recordingEngine(sent: C7SeedRequest[]): C7SeedEngine {
  return {
    url: "http://engine.test/engine-rest",
    send: (_target, request) => {
      if (request !== undefined) sent.push(request)
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ id: "pi-1" }),
        text: () => Promise.resolve(""),
      })
    },
    wait: () => Promise.resolve(),
  }
}

describe("the seed of a Long beyond 2^53", () => {
  it("starts the command world's ended instance with it typed Long, every digit in the body", async () => {
    const sent: C7SeedRequest[] = []

    await start(recordingEngine(sent), endedInstance(), "pulse-order:2:d3")

    expect(sent.map(({ body }) => body)).toStrictEqual([
      '{"businessKey":"CMD-ENDED","variables":{' +
        '"route":{"value":"express","type":"String"},' +
        '"ledger":{"value":9007199254740993,"type":"Long"}}}',
    ])
  })
})
