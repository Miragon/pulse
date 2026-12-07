import { InstanceId } from "@miragon/pulse-engine-core"
import { CASE, ConformanceKit, type ConformanceHarness } from "@miragon/pulse-engine-core/testing"
import { InstanceScreen, ScreenJson } from "@miragon/pulse-screens/builder"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { C7Adapter } from "../src/index.js"
import {
  ENGINE_IMAGE,
  RUNS_ON_CAMUNDA_7,
  startEngine,
  type RunningEngine,
} from "./support/engine-container.js"
import { seedWorld } from "./support/world.js"

const UNREACHABLE_URL = "http://127.0.0.1:9/engine-rest"
const VARIABLES_ONE_PAST_THE_TYPED_READ = 501
const TYPED_VARIABLES_READ = 500
const LIST_LAWS = ConformanceKit.runtimeLaws().filter(({ name }) => name === CASE.detailListsWhole)

const CLUSTER_PREVIEW_CHARACTERS = 8_191
const LONG_NOTE = JSON.stringify({ note: "n".repeat(CLUSTER_PREVIEW_CHARACTERS * 2) })

interface TypedValue {
  readonly value: string | number
  readonly type: "String" | "Integer" | "Json"
}

const ROUTE: TypedValue = { value: "review", type: "String" }

function linesOf(count: number): Record<string, TypedValue> {
  return Object.fromEntries(
    Array.from({ length: count - 1 }, (_, index): [string, TypedValue] => [
      `line${String(index).padStart(3, "0")}`,
      { value: index, type: "Integer" },
    ]),
  )
}

async function startReviewedOrder(
  url: string,
  definitionId: string,
  businessKey: string,
  variables: Readonly<Record<string, TypedValue>>,
): Promise<string> {
  const response = await fetch(
    `${url}/process-definition/${encodeURIComponent(definitionId)}/start`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessKey, variables: { route: ROUTE, ...variables } }),
    },
  )
  if (!response.ok) {
    throw new Error(`POST /process-definition/${definitionId}/start: HTTP ${response.status}`)
  }
  return ((await response.json()) as { readonly id: string }).id
}

describe.skipIf(!RUNS_ON_CAMUNDA_7)(`the lists of an instance on ${ENGINE_IMAGE}`, () => {
  const adapter = new C7Adapter()
  let engine: RunningEngine | undefined
  let harness: ConformanceHarness | undefined
  let cut: InstanceId | undefined

  beforeAll(async () => {
    engine = await startEngine()
    const world = await seedWorld(engine.url)
    harness = {
      runtime: adapter.runtime({ endpoint: engine.url, credentials: { kind: "none" } }),
      unreachableRuntime: adapter.runtime({
        endpoint: UNREACHABLE_URL,
        credentials: { kind: "none" },
      }),
      world,
    }
    cut = InstanceId(
      await startReviewedOrder(
        engine.url,
        world.definitionIds["order@1"],
        "VAR-501",
        linesOf(VARIABLES_ONE_PAST_THE_TYPED_READ),
      ),
    )
  })

  afterAll(async () => {
    await engine?.stop()
  })

  new ConformanceKit(test).registerRuntimeLaws(
    () =>
      harness === undefined
        ? Promise.reject(new Error("the engine did not start"))
        : Promise.resolve(harness),
    LIST_LAWS,
  )

  function started(): { harness: ConformanceHarness; cut: InstanceId; url: string } {
    if (harness === undefined || cut === undefined || engine === undefined) {
      throw new Error("the engine did not start")
    }
    return { harness, cut, url: engine.url }
  }

  test("detail: an order past its 500 typed variables says its variables alone cut, never its path, its incidents or its waits", async () => {
    const { harness: seeded, cut: id } = started()

    const detail = await seeded.runtime.getInstanceDetail(id)

    expect(detail?.truncated).toStrictEqual({
      path: false,
      incidents: false,
      waitStates: false,
      variables: true,
    })
    expect(detail?.variables).toHaveLength(TYPED_VARIABLES_READ)
    expect(detail?.waitStates).toHaveLength(1)
  })

  test("screens: that order's instance screen counts the Variables tab alone as a lower bound", async () => {
    const { harness: seeded, cut: id } = started()

    const model = await InstanceScreen.read("variables-cut", id, seeded.runtime, () => new Date())
    const screen =
      model === undefined ? expect.fail(`no instance ${id}`) : ScreenJson.instance(model)

    expect(screen.cut).toStrictEqual(["variables"])
    expect(screen.truncated).toBe(true)
    expect(screen.variables).toHaveLength(TYPED_VARIABLES_READ)
    expect(screen.headline?.code).not.toBe("incidentsAtLeast")
  })

  test("variables: a value as long as one a cluster lists cut reads whole, listed and by its name", async () => {
    const { harness: seeded, url } = started()
    const id = InstanceId(
      await startReviewedOrder(url, seeded.world.definitionIds["order@1"], "VAR-LONG", {
        note: { value: LONG_NOTE, type: "Json" },
      }),
    )
    const whole = {
      name: "note",
      scope: { kind: "instance" },
      valueJson: LONG_NOTE,
      truncated: false,
      kind: "json",
      type: "Json",
    }

    const listed = await seeded.runtime.getInstanceVariables(id)
    const named = await seeded.runtime.getInstanceVariables(id, "note")

    expect(listed?.find(({ name }) => name === "note")).toStrictEqual(whole)
    expect(named).toStrictEqual([whole])
  })
})
