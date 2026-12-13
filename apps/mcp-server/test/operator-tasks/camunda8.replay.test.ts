import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, it, vi } from "vitest"
import { bootServer } from "../boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "../engine-goldens/fake-c8-cluster.js"
import { NOW } from "../engine-goldens/goldens.js"
import { type ClusterOperation, clusterAnswer } from "../engine-goldens/medium-c8-routes.js"
import { clusterWrites } from "../engine-goldens/medium-c8-writes.js"
import { type MediumEngines, startMediumEngines } from "../engine-goldens/medium-engines.js"
import { mediumRoutes } from "../engine-goldens/medium-routes.js"
import { MediumWorld } from "../engine-goldens/medium-world.js"
import { unanswered } from "../engine-goldens/request-count-goldens.js"
import { CAMUNDA_8_TASKS, CLUSTER, FLEET_BOARD } from "./camunda8-tasks.js"
import { CAMUNDA_8_WRITES } from "./camunda8-writes.js"
import { type OperatorTask, replay, type World } from "./replay.js"
import { expectScored, readScore } from "./score.js"

/**
 * The operator tasks on a Camunda 8 cluster (#343, the gate of #841's model tools), each replayed
 * over MCP on a server booted for it alone against the medium cluster `c8` (camunda8-tasks.ts)
 * behind the client credentials grant, the default, beside the Camunda 7 engine `shop` of the
 * medium world, so a Camunda 7-only tool is listed and refuses the cluster at call time: a read on
 * the read-only floor (`createApp` without OAuth), a write (camunda8-writes.ts, #942) in its
 * toolset on a server with OAuth whose profile of the cluster says "readOnly": false, the cluster
 * answering its writes (medium-c8-writes.ts). Each task's outcome is held to its line in
 * score.json.
 */

const TASKS: readonly OperatorTask[] = [...CAMUNDA_8_TASKS, ...CAMUNDA_8_WRITES]

const SCORE = readScore()
const SECRET = "ENGINE_SECRET_C8"
const sent: ClusterOperation[] = []
let c8: FakeC8Cluster
let shop: MediumEngines
let boards: string

const world: World = {
  forget: () => {
    sent.length = 0
    shop.reset()
  },
  sent: () =>
    sent.map(({ engine, operation, asked, body, key }) => ({
      engine,
      operation,
      asked,
      ...(body === undefined ? {} : { body }),
      ...(key === undefined ? {} : { key }),
    })),
  problems: () => unanswered([...sent, ...shop.sent]),
}

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  boards = fs.mkdtempSync(path.join(os.tmpdir(), "operator-tasks-c8-"))
  fs.writeFileSync(path.join(boards, "fleet.board.json"), JSON.stringify(FLEET_BOARD))
  c8 = await startC8Cluster(clusterAnswer(CLUSTER, "c8", sent, clusterWrites(CLUSTER)))
  shop = await startMediumEngines({ shop: mediumRoutes(new MediumWorld({ keys: 6 })) })
})

afterAll(async () => {
  await c8?.close()
  await shop?.close()
  fs.rmSync(boards, { recursive: true, force: true })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("the operator tasks on a Camunda 8 cluster", () => {
  it.each(TASKS.map((task) => [task.id, task] as const))("%s", async (id, task) => {
    const writes = task.toolset === undefined ? {} : { readOnly: false }
    const server = await bootServer({
      signedIn: task.toolset !== undefined,
      env: {
        MCP_ACTIVE_MODULES: task.toolset === undefined ? undefined : `engine:${task.toolset}`,
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({
          profiles: {
            c8: { ...c8.profile(SECRET), ...writes },
            shop: { url: shop.urlOf("shop"), flavor: "cibseven" },
          },
        }),
        [SECRET]: "secret-of-c8",
        ENGINE_DEFAULT: "c8",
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
