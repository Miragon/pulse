import { describe, expect, test } from "vitest"
import type { CurrentCall } from "../../src/port/current-call.js"
import { OneCallClient } from "../../src/reading/one-call-client.js"
import { FakeCamundaRest, page } from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const FIRST = { call: "first" }
const SECOND = { call: "second" }

function callsOf(): {
  readonly currentCall: CurrentCall
  readonly moveTo: (call: object | undefined) => void
} {
  let current: object | undefined = FIRST
  return {
    currentCall: () => current,
    moveTo: (call) => {
      current = call
    },
  }
}

const PROCESSES = {
  route: "POST /process-definitions/statistics/process-instances",
  answer: { items: [] },
}
const BY_VERSION = {
  route: "POST /process-definitions/statistics/process-instances-by-version",
  answer: { items: [] },
}

function routesOf(camunda: FakeCamundaRest): string[] {
  return camunda.requests.map((request) => request.route)
}

describe("the client of one call, held past it", () => {
  test("reads a count anew in a later call and outside any, after a deployment", async () => {
    let deployed = 1
    const camunda = new FakeCamundaRest([
      {
        route: "POST /process-definitions/search",
        answer: () =>
          page(
            Array.from({ length: deployed }, (_, at) => definition(`${at + 1}`, "order", at + 1)),
          ),
      },
    ])
    const { currentCall, moveTo } = callsOf()
    const client = new OneCallClient(camunda, currentCall)

    expect(await client.versionsOf("order")).toHaveLength(1)
    deployed = 2
    expect(await client.versionsOf("order")).toHaveLength(1)
    moveTo(SECOND)
    expect(await client.versionsOf("order")).toHaveLength(2)
    expect(await client.versionsOf("order")).toHaveLength(2)
    moveTo(undefined)
    expect(await client.versionsOf("order")).toHaveLength(2)

    expect(routesOf(camunda)).toHaveLength(4)
  })

  test("shares no count where it was built outside any call, in no call", async () => {
    const camunda = new FakeCamundaRest([PROCESSES])
    const { currentCall, moveTo } = callsOf()
    moveTo(undefined)
    const client = new OneCallClient(camunda, currentCall)

    await client.processStatistics()
    await client.processStatistics()
    moveTo(FIRST)
    await Promise.all([client.processStatistics(), client.processStatistics()])

    expect(routesOf(camunda)).toEqual(Array.from({ length: 4 }, () => PROCESSES.route))
  })

  test("answers a read its call sent and is still out only to the reads of that call", async () => {
    let answer: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => {
      answer = resolve
    })
    const camunda = new FakeCamundaRest([{ route: BY_VERSION.route, answer: () => held }])
    const { currentCall, moveTo } = callsOf()
    const client = new OneCallClient(camunda, currentCall)

    const first = client.versionStatistics("order")
    moveTo(SECOND)
    const later = client.versionStatistics("order")
    moveTo(FIRST)
    const stillFirst = client.versionStatistics("order")
    answer({ items: [] })

    expect(await Promise.all([first, later, stillFirst])).toEqual([[], [], []])
    expect(routesOf(camunda)).toEqual([BY_VERSION.route, BY_VERSION.route])
  })

  test("gives a part made in a later call no count of the call it was built in", async () => {
    const camunda = new FakeCamundaRest([BY_VERSION])
    const { currentCall, moveTo } = callsOf()
    const client = new OneCallClient(camunda, currentCall)

    await client.part().versionStatistics("order")
    moveTo(SECOND)
    const part = client.part()
    await part.versionStatistics("order")

    expect(routesOf(camunda)).toEqual([BY_VERSION.route, BY_VERSION.route])
    expect(part.sharedSince()).toBe(Infinity)
  })
})
