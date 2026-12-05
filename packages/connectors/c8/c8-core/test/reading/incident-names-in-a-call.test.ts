import { BpmnProcessId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import type { CurrentCall } from "../../src/port/current-call.js"
import {
  FakeCamundaRest,
  page,
  problem,
  type RestRoute,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { definition, incident } from "../support/rows.js"

const ORDER = BpmnProcessId("order")
const VERSIONS = "POST /process-definitions/search"
const INCIDENTS = "POST /incidents/search"
const BY_VERSION: RestRoute = {
  route: "POST /process-definitions/statistics/process-instances-by-version",
  answer: { items: [] },
}
const NEWEST_VERSIONS_FIRST = [{ field: "version", order: "DESC" }]

const keysOf = (count: number) => Array.from({ length: count }, (_, at) => String(100 + at))
const versionsOf = (keys: readonly string[]) =>
  keys.map((key, at) => definition(key, "order", at + 1))
const incidentsOn = (keys: readonly string[]) =>
  page(keys.map((key, at) => incident(String(900 + at), { processDefinitionKey: key })))
const namesOf = (keys: readonly string[]) =>
  keys.map((key, at) => ({
    id: key,
    bpmnProcessId: "order",
    tenantId: null,
    version: at + 1,
    name: "order name",
  }))

const answeredAfterTheReadsBeside = (answer: unknown) => async (): Promise<unknown> => {
  await new Promise((resolve) => setTimeout(resolve, 5))
  return answer
}

const CALL = { call: "one" }

function callOver(routes: readonly RestRoute[], currentCall: CurrentCall = () => CALL) {
  const camunda = new FakeCamundaRest(routes)
  const runtime = C8Runtime.over(camunda, { wordsOf: () => ({ message: "failed" }), currentCall })
  const sent = () => camunda.requests.map(({ route }) => route).toSorted()
  return { camunda, runtime, sent }
}

const scanOf = (runtime: C8Runtime) =>
  runtime.part().searchIncidents({ bpmnProcessId: ORDER }, { limit: 10 })

describe("the names of a part's incidents in a call that lists their process's versions", () => {
  test("come from that versions search while it is out, with no read of their own", async () => {
    const keys = keysOf(2)
    const { runtime, sent } = callOver([
      TOPOLOGY,
      { route: VERSIONS, answer: answeredAfterTheReadsBeside(page(versionsOf(keys))) },
      BY_VERSION,
      { route: INCIDENTS, answer: incidentsOn(keys) },
    ])

    const [listed, { items }] = await Promise.all([
      runtime.part().listVersions(ORDER, null),
      scanOf(runtime),
    ])
    const again = await scanOf(runtime)

    expect(listed).toHaveLength(2)
    expect(items.map(({ definition: named }) => named)).toEqual(namesOf(keys))
    expect(again.items).toEqual(items)
    expect(sent()).toEqual(["GET /topology", INCIDENTS, INCIDENTS, VERSIONS, BY_VERSION.route])
  })

  test("come from it after it answered, more than eight without a search of their own", async () => {
    const keys = keysOf(9)
    const { camunda, runtime, sent } = callOver([
      TOPOLOGY,
      { route: VERSIONS, answer: page(versionsOf(keys)) },
      BY_VERSION,
      { route: INCIDENTS, answer: incidentsOn(keys) },
    ])

    await runtime.part().listVersions(ORDER, null)
    const { items } = await scanOf(runtime)

    expect(items.map(({ definition: named }) => named)).toEqual(namesOf(keys))
    expect(sent()).toEqual(["GET /topology", INCIDENTS, VERSIONS, BY_VERSION.route])
    expect(camunda.bodiesOf(VERSIONS)).toEqual([
      {
        filter: { processDefinitionId: "order" },
        sort: NEWEST_VERSIONS_FIRST,
        page: { limit: 500 },
      },
    ])
  })

  test("read a version the search does not list (deployed since) by its key alone", async () => {
    const keys = keysOf(3)
    const { runtime, sent } = callOver([
      TOPOLOGY,
      { route: VERSIONS, answer: page(versionsOf(keys.slice(0, 2))) },
      BY_VERSION,
      { route: INCIDENTS, answer: incidentsOn(keys) },
      { route: "GET /process-definitions/102", answer: definition("102", "order", 3) },
    ])

    await runtime.part().listVersions(ORDER, null)
    const { items } = await scanOf(runtime)

    expect(items.map(({ definition: named }) => named)).toEqual(namesOf(keys))
    expect(sent()).toEqual([
      "GET /process-definitions/102",
      "GET /topology",
      INCIDENTS,
      VERSIONS,
      BY_VERSION.route,
    ])
  })
})

describe("the names of a part's incidents without such a versions search", () => {
  const byKey = (keys: readonly string[]): RestRoute[] =>
    keys.map((key, at) => ({
      route: `GET /process-definitions/${key}`,
      answer: definition(key, "order", at + 1),
    }))

  test("are read by their keys where the search the part waited on failed", async () => {
    const keys = keysOf(2)
    const { runtime, sent } = callOver([
      TOPOLOGY,
      {
        route: VERSIONS,
        answer: answeredAfterTheReadsBeside(problem(500, "INTERNAL", "gateway restarting")),
      },
      BY_VERSION,
      { route: INCIDENTS, answer: incidentsOn(keys) },
      ...byKey(keys),
    ])

    const [listed, scanned] = await Promise.allSettled([
      runtime.part().listVersions(ORDER, null),
      scanOf(runtime),
    ])

    expect(listed.status).toBe("rejected")
    expect(scanned).toMatchObject({ status: "fulfilled", value: { items: [{}, {}] } })
    expect(sent()).toEqual([
      "GET /process-definitions/100",
      "GET /process-definitions/101",
      "GET /topology",
      INCIDENTS,
      VERSIONS,
      BY_VERSION.route,
    ])
  })

  test("are read by their keys where the call lists none of their process", async () => {
    const keys = keysOf(2)
    const { runtime, sent } = callOver([
      TOPOLOGY,
      { route: INCIDENTS, answer: incidentsOn(keys) },
      ...byKey(keys),
    ])

    const { items } = await scanOf(runtime)

    expect(items.map(({ definition: named }) => named)).toEqual(namesOf(keys))
    expect(sent()).toEqual([
      "GET /process-definitions/100",
      "GET /process-definitions/101",
      "GET /topology",
      INCIDENTS,
    ])
  })

  test("are read by their keys in a later call than the one that listed the versions", async () => {
    const keys = keysOf(2)
    let current: object = CALL
    const { runtime, sent } = callOver(
      [
        TOPOLOGY,
        { route: VERSIONS, answer: page(versionsOf(keys)) },
        BY_VERSION,
        { route: INCIDENTS, answer: incidentsOn(keys) },
        ...byKey(keys),
      ],
      () => current,
    )

    await runtime.part().listVersions(ORDER, null)
    current = { call: "later" }
    const { items } = await scanOf(runtime)

    expect(items.map(({ definition: named }) => named)).toEqual(namesOf(keys))
    expect(sent()).toEqual([
      "GET /process-definitions/100",
      "GET /process-definitions/101",
      "GET /topology",
      INCIDENTS,
      VERSIONS,
      BY_VERSION.route,
    ])
  })
})
