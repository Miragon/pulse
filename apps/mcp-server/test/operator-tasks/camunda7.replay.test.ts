import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, it, vi } from "vitest"
import { bootServer } from "../boot-server.js"
import { NOW } from "../engine-goldens/goldens.js"
import { type MediumEngines, startMediumEngines } from "../engine-goldens/medium-engines.js"
import { unanswered } from "../engine-goldens/request-count-goldens.js"
import { CAMUNDA_7_READS, ENGINES, FLEET_BOARD } from "./camunda7-reads.js"
import { type EngineRequest, replayRoutes } from "./camunda7-world.js"
import { CAMUNDA_7_WRITES } from "./camunda7-writes.js"
import { type OperatorTask, replay, type World } from "./replay.js"
import { expectScored, readScore } from "./score.js"

/**
 * The operator tasks on Camunda 7 engines (#343), each replayed over MCP on a server booted for it
 * alone (`createApp`, its toolset's surface), so no floor or cache of one task reaches the next,
 * against the medium engines `prod-1` and `prod-2` (camunda7-world.ts) and a board of both. Each
 * task's outcome is held to its line in score.json.
 */

const CAMUNDA_7_TASKS: readonly OperatorTask[] = [...CAMUNDA_7_READS, ...CAMUNDA_7_WRITES]

const SCORE = readScore()
const requests: EngineRequest[] = []
let engines: MediumEngines
let boards: string

const world: World = {
  forget: () => {
    engines.reset()
    requests.length = 0
  },
  sent: () => [...requests],
  problems: () => unanswered(engines.sent),
}

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  boards = fs.mkdtempSync(path.join(os.tmpdir(), "operator-tasks-"))
  fs.writeFileSync(path.join(boards, "fleet.board.json"), JSON.stringify(FLEET_BOARD))
  engines = await startMediumEngines(
    Object.fromEntries(
      Object.entries(ENGINES).map(([id, engine]) => [id, replayRoutes(engine, id, requests)]),
    ),
  )
})

afterAll(async () => {
  await engines?.close()
  fs.rmSync(boards, { recursive: true, force: true })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("the operator tasks on Camunda 7 engines", () => {
  it.each(CAMUNDA_7_TASKS.map((task) => [task.id, task] as const))("%s", async (id, task) => {
    const server = await bootServer({
      env: {
        MCP_ACTIVE_MODULES: `engine:${task.toolset ?? "read-only"}`,
        ENGINES_JSON: JSON.stringify({
          profiles: Object.fromEntries(
            Object.keys(ENGINES).map((engine) => [
              engine,
              { url: engines.urlOf(engine), flavor: "cibseven" },
            ]),
          ),
        }),
        ENGINE_DEFAULT: "prod-1",
        ENGINE_BOARDS_DIR: boards,
        TZ: "UTC",
      },
    })
    try {
      const { tools } = await server.client.listTools()
      expectScored(SCORE[id], id, await replay(task, { client: server.client, tools, world }))
    } finally {
      await server.close()
    }
  })
})
