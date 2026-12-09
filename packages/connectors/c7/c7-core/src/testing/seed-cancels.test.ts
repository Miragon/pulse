import { WORLD_CANCEL_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, it } from "vitest"
import type { C7SeedAnswer, C7SeedEngine, C7SeedRequest } from "./c7-world.js"
import { seedC7CancelWorld } from "./seed-world.js"

const ROOT = "http://engine.test/engine-rest"
const WORLD = {
  definitionIds: {
    "label@1": "pulse-label:1:d1",
    "order@1": "pulse-order:1:d2",
    "order@2": "pulse-order:2:d3",
    "dispatch@1": "pulse-dispatch:1:d4",
  },
}
const CALLED = "GET /process-instance?superProcessInstance=pi-CMD-CALLER"
const CHAINED = "GET /process-instance?superProcessInstance=pi-CMD-CHAIN"
const INCIDENTS = "GET /incident?processInstanceId=pi-CMD-CANCEL"

function answer(body: unknown): C7SeedAnswer {
  return {
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }
}

/** An engine whose failing instance holds its incident and whose callers their calls from the second poll. */
class CancelEngine implements C7SeedEngine {
  readonly url = ROOT
  readonly lines: string[] = []
  readonly waits: number[] = []

  constructor(private readonly shownFrom = 2) {}

  send(url: string, request?: C7SeedRequest): Promise<C7SeedAnswer> {
    const line = `${request?.method ?? "GET"} ${url.slice(ROOT.length)}`
    this.lines.push(line)
    const polled = this.lines.filter((sent) => sent === line).length >= this.shownFrom
    if (line.endsWith("/start")) {
      const { businessKey } = JSON.parse(request?.body ?? "{}") as { businessKey: string }
      return Promise.resolve(answer({ id: `pi-${businessKey}` }))
    }
    if (line === INCIDENTS) {
      return Promise.resolve(answer(polled ? [{ id: "i-1", rootCauseIncidentId: "i-1" }] : []))
    }
    return Promise.resolve(answer(polled ? [{ id: "pi-label" }] : []))
  }

  wait(ms: number): Promise<void> {
    this.waits.push(ms)
    return Promise.resolve()
  }
}

describe("seedC7CancelWorld", () => {
  it("starts each instance on its version, then waits for the failing one's incident and each caller's call", async () => {
    const engine = new CancelEngine()

    const world = await seedC7CancelWorld(engine, WORLD_CANCEL_INSTANCES, WORLD)

    expect(world).toStrictEqual({
      instanceIds: {
        "CMD-CANCEL": "pi-CMD-CANCEL",
        "CMD-CALLER": "pi-CMD-CALLER",
        "CMD-DONE": "pi-CMD-DONE",
        "CMD-CHAIN": "pi-CMD-CHAIN",
      },
    })
    expect(engine.lines).toEqual([
      "POST /process-definition/pulse-order%3A2%3Ad3/start",
      "POST /process-definition/pulse-dispatch%3A1%3Ad4/start",
      "POST /process-definition/pulse-order%3A2%3Ad3/start",
      "POST /process-definition/pulse-dispatch%3A1%3Ad4/start",
      INCIDENTS,
      INCIDENTS,
      CALLED,
      CALLED,
      CHAINED,
      CHAINED,
    ])
    expect(engine.waits).toEqual([1000, 1000, 1000])
  })

  it("fails once a caller called no instance within two minutes", async () => {
    await expect(
      seedC7CancelWorld(
        new CancelEngine(Number.POSITIVE_INFINITY),
        WORLD_CANCEL_INSTANCES.slice(1, 2),
        WORLD,
      ),
    ).rejects.toThrow("the instance pi-CMD-CALLER called none after")
  })
})
