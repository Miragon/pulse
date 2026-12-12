import { WORLD_VARIABLE_INSTANCES } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import {
  C8_WORLD,
  type C8SeedAnswer,
  type C8SeedEngine,
  type C8SeedRequest,
} from "../../src/testing/c8-world.js"
import { C8VariableSeed } from "../../src/testing/seed-variables.js"

const ROOT = "http://cluster.test/v2"
const PLAN = { definitionId: "order-2", instances: WORLD_VARIABLE_INSTANCES }
const VARIABLES = "POST /variables/search"
const INSTANCES = "POST /process-instances/search"

type Shown = readonly { readonly processInstanceKey: string; readonly state: string }[]

const EDIT_WAITS = { processInstanceKey: "pi-CMD-EDIT", state: "ACTIVE" }
const SETTLED: Shown = [EDIT_WAITS, { processInstanceKey: "pi-CMD-ENDED", state: "COMPLETED" }]

class VariableCluster implements C8SeedEngine {
  readonly url = ROOT
  readonly sent: { readonly line: string; readonly body: string }[] = []
  private clock = 0

  constructor(
    private readonly exportedPerSearch = 1,
    private readonly instanceAnswersInTurn: readonly Shown[] = [SETTLED],
  ) {}

  bodiesOf(line: string): unknown[] {
    return this.sent
      .filter((sent) => sent.line === line)
      .map(({ body }) => JSON.parse(body) as unknown)
  }

  send(url: string, request: C8SeedRequest): Promise<C8SeedAnswer> {
    const line = `${request.method} ${url.slice(ROOT.length)}`
    this.sent.push({ line, body: request.body })
    const body =
      line === VARIABLES
        ? { items: this.exported() }
        : line === INSTANCES
          ? { items: this.shown() }
          : {
              processInstanceKey: `pi-${(JSON.parse(request.body) as { businessId: string }).businessId}`,
            }
    const text = JSON.stringify(body)
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(text) })
  }

  wait(ms: number): Promise<void> {
    this.clock += ms
    return Promise.resolve()
  }

  now(): number {
    return this.clock
  }

  private exported() {
    const all = ["pi-CMD-EDIT", "pi-CMD-EDIT", "pi-CMD-EDIT", "pi-CMD-ENDED", "pi-CMD-ENDED"]
    const searches = this.sent.filter(({ line }) => line === VARIABLES).length
    return all
      .slice(0, searches * this.exportedPerSearch)
      .map((processInstanceKey) => ({ processInstanceKey }))
  }

  private shown(): Shown {
    const searches = this.sent.filter(({ line }) => line === INSTANCES).length
    const answers = this.instanceAnswersInTurn
    return answers[Math.min(searches, answers.length) - 1] ?? []
  }
}

describe("the seed of the command world's variable part", () => {
  test("starts each instance on its version with its variables, until the export holds them all", async () => {
    const cluster = new VariableCluster()

    const world = await C8VariableSeed.seed(cluster, PLAN)

    expect(world).toStrictEqual({
      instanceIds: { "CMD-EDIT": "pi-CMD-EDIT", "CMD-ENDED": "pi-CMD-ENDED" },
    })
    expect(cluster.bodiesOf("POST /process-instances")).toStrictEqual([
      {
        processDefinitionKey: "order-2",
        tenantId: "<default>",
        businessId: "CMD-EDIT",
        variables: { route: "review", amount: 42, note: "first" },
      },
      {
        processDefinitionKey: "order-2",
        tenantId: "<default>",
        businessId: "CMD-ENDED",
        variables: { route: "express", ledger: expect.any(Number) as unknown },
      },
    ])
    expect(cluster.bodiesOf(VARIABLES)).toHaveLength(5)
    expect(cluster.bodiesOf(VARIABLES)[0]).toStrictEqual({
      filter: { processInstanceKey: { $in: ["pi-CMD-EDIT", "pi-CMD-ENDED"] } },
      page: { limit: 100 },
    })
  })

  test("gives up when the variables never show", async () => {
    await expect(C8VariableSeed.seed(new VariableCluster(0), PLAN)).rejects.toThrow(
      `the cluster did not show the variables of each variable instance within ${String(C8_WORLD.settledWithinMs)} ms`,
    )
  })

  test("waits until the instance search shows each instance as it waits or ended, past the variables", async () => {
    const instanceIndexLagging: Shown[] = [
      [],
      [EDIT_WAITS],
      [EDIT_WAITS, { ...EDIT_WAITS, processInstanceKey: "pi-CMD-ENDED" }],
      SETTLED,
    ]
    const cluster = new VariableCluster(5, instanceIndexLagging)

    await C8VariableSeed.seed(cluster, PLAN)

    expect(cluster.bodiesOf(VARIABLES)).toHaveLength(1)
    expect(cluster.bodiesOf(INSTANCES)).toHaveLength(4)
    expect(cluster.bodiesOf(INSTANCES)[0]).toStrictEqual({
      filter: { processInstanceKey: { $in: ["pi-CMD-EDIT", "pi-CMD-ENDED"] } },
      page: { limit: 100 },
    })
  })

  test("gives up when the instance search never shows them", async () => {
    await expect(C8VariableSeed.seed(new VariableCluster(5, [[]]), PLAN)).rejects.toThrow(
      `the cluster did not show each variable instance as it waits or ended within ${String(C8_WORLD.settledWithinMs)} ms`,
    )
  })
})
