import { WORLD_JOB, WORLD_JOB_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, it } from "vitest"
import type { C7SeedAnswer, C7SeedEngine, C7SeedRequest } from "./c7-world.js"
import { seedC7JobWorld } from "./seed-jobs.js"

const ROOT = "http://engine.test/engine-rest"
const PLAN = {
  deployment: { alias: "invoice@1", process: "invoice" },
  diagram: "<invoice/>",
  instances: WORLD_JOB_INSTANCES,
  retriesLeft: WORLD_JOB.retriesLeft,
}

function answer(status: number, body?: unknown): C7SeedAnswer {
  return {
    ok: status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(String(body)),
  }
}

/**
 * A C7 engine that starts each instance with an id of its business key and, on the second poll of
 * a read, shows it settled: a job failed once with its retries left, an instance ended, a root
 * incident raised; it records what it was sent. One that never settles shows the first answer on
 * every poll.
 */
class JobEngine implements C7SeedEngine {
  readonly url = ROOT
  readonly sent: { readonly line: string; readonly body: string }[] = []

  constructor(private readonly settles = true) {}

  send(url: string, request?: C7SeedRequest): Promise<C7SeedAnswer> {
    const line = `${request?.method ?? "GET"} ${url.slice(ROOT.length)}`
    const body = request?.body ?? ""
    this.sent.push({ line, body })
    return Promise.resolve(this.answerTo(line, body))
  }

  wait(): Promise<void> {
    return Promise.resolve()
  }

  private answerTo(line: string, body: string): C7SeedAnswer {
    const id = line.slice(line.indexOf("=") + 1)
    const settled = this.settles && this.sent.filter((each) => each.line === line).length > 1
    if (line === "POST /deployment/create") {
      return answer(200, { deployedProcessDefinitions: { "invoice:1": { id: "invoice:1" } } })
    }
    if (line.endsWith("/start")) {
      return answer(200, { id: `of-${(JSON.parse(body) as { businessKey: string }).businessKey}` })
    }
    if (line.startsWith("GET /job?")) {
      return answer(200, [{ id: `job-${id}`, retries: settled ? WORLD_JOB.retriesLeft : 3 }])
    }
    if (line.startsWith("GET /process-instance?")) return answer(200, settled ? [] : [{ id }])
    if (line.startsWith("GET /incident?")) {
      return answer(200, settled ? [{ id, rootCauseIncidentId: id }] : [])
    }
    return answer(204)
  }
}

describe("seedC7JobWorld", () => {
  it("starts each instance with its outcome, then brings each job to it, the canceled one out of retries first", async () => {
    const engine = new JobEngine()

    const world = await seedC7JobWorld(engine, PLAN)

    expect(world).toStrictEqual({
      definitionId: "invoice:1",
      instanceIds: {
        "JOB-RETRIES-LEFT": "of-JOB-RETRIES-LEFT",
        "JOB-COMPLETED": "of-JOB-COMPLETED",
        "JOB-CANCELED": "of-JOB-CANCELED",
      },
    })
    const starts = engine.sent.filter(({ line }) => line.endsWith("/start"))
    expect(starts.map(({ body }) => JSON.parse(body) as unknown)).toStrictEqual(
      WORLD_JOB_INSTANCES.map(({ businessKey, outcome }) => ({
        businessKey,
        variables: { outcome: { value: outcome, type: "String" } },
      })),
    )
    expect(
      engine.sent.map(({ line }) => line).filter((line) => !line.startsWith("POST")),
    ).toStrictEqual([
      "GET /job?processInstanceId=of-JOB-RETRIES-LEFT",
      "GET /job?processInstanceId=of-JOB-RETRIES-LEFT",
      "GET /process-instance?processInstanceIds=of-JOB-COMPLETED",
      "GET /process-instance?processInstanceIds=of-JOB-COMPLETED",
      "GET /job?processInstanceId=of-JOB-CANCELED",
      "GET /job?processInstanceId=of-JOB-CANCELED",
      "PUT /job/job-of-JOB-CANCELED/retries",
      "GET /incident?processInstanceId=of-JOB-CANCELED",
      "GET /incident?processInstanceId=of-JOB-CANCELED",
      "DELETE /process-instance/of-JOB-CANCELED?skipCustomListeners=true",
    ])
    expect(engine.sent.find(({ line }) => line.startsWith("PUT"))?.body).toBe('{"retries":0}')
  })

  it("fails once a job keeps the wrong retries past two minutes, naming it", async () => {
    await expect(seedC7JobWorld(new JobEngine(false), PLAN)).rejects.toThrow(
      "the job world shows no job of of-JOB-RETRIES-LEFT with 2 retries after 120000 ms",
    )
  })
})
