import { afterEach, describe, expect, it } from "vitest"
import { cibsevenProvider } from "../providers/index.js"
import {
  clientFor,
  startFakeEngine,
  type FakeEngine,
  type FakeRoutes,
  type RecordedRequest,
} from "../tools/test-support/fake-engine.js"
import { buildProcessInstancesData } from "./cockpit-data.js"
import { buildInstanceDetailData } from "./instance-detail-data.js"

// #348 (3): a key of 25 characters gets ids of `<key>:<version>:<uuid>` up to version 9; from
// version 10 on that id is longer than 64 characters, and the engine stores a bare generated id,
// which names no version. A row's version is the one its version read by id names (the reads the
// views already send for its key, its name or its tenant), never only the parse of its id. An
// activity's incidents link to the version the contract's search read
// (`activity-incidents-data.test.ts`).

const KEY = "customerOnboardingProcess"
const NAMED = `${KEY}:9:0b7d4c33-9a51-3d2e-8f40-b7aa6f1c2a9e`
const BARE = "6f1c2a9e-0b7d-4c33-9a51-3d2e8f40b7aa"
const VERSIONS = [
  { id: NAMED, key: KEY, name: "Onboarding", version: 9 },
  { id: BARE, key: KEY, name: "Onboarding", version: 10 },
]

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

async function engineWith(routes: FakeRoutes) {
  const engine = await startFakeEngine(routes, { body: [] })
  engines.push(engine)
  return { engine, client: clientFor(engine) }
}

/** The key's versions: the latest by the key, those a query names by their ids. */
const definitions: FakeRoutes = {
  "GET /process-definition": (r: RecordedRequest) => {
    const named = r.query.processDefinitionIdIn?.split(",")
    return {
      body: named === undefined ? VERSIONS.slice(-1) : VERSIONS.filter((v) => named.includes(v.id)),
    }
  },
}

/** A page of two instances of the key: one on version 9, one on version 10's bare id. */
const instanceList: FakeRoutes = {
  ...definitions,
  "POST /process-instance": {
    body: [
      { id: "p9", definitionId: NAMED, businessKey: "BK-9", suspended: false },
      { id: "p10", definitionId: BARE, businessKey: "BK-10", suspended: false },
    ],
  },
  "POST /process-instance/count": { body: { count: 2 } },
  "GET /process-definition/statistics": {
    body: VERSIONS.map((v) => ({ id: v.id, instances: 1, incidents: [], definition: v })),
  },
}

const byIdReads = (engine: FakeEngine) =>
  engine.requests
    .filter((r) => r.path === "/process-definition" && r.query.processDefinitionIdIn)
    .map((r) => r.query.processDefinitionIdIn)

describe("an instance list names each row's version (#348)", () => {
  it("of every process: from the versions it reads by id for their names", async () => {
    const { client } = await engineWith(instanceList)

    const data = await buildProcessInstancesData(client, "engine-a", {})

    expect(data.instances.map((i) => [i.id, i.version])).toEqual([
      ["p9", 9],
      ["p10", 10],
    ])
  })

  it("of one key: a bare id's version read by its id, the one an id names without a read", async () => {
    const { client, engine } = await engineWith(instanceList)

    const data = await buildProcessInstancesData(client, "engine-a", { processDefinitionKey: KEY })

    expect(data.instances.map((i) => [i.id, i.version])).toEqual([
      ["p9", 9],
      ["p10", 10],
    ])
    expect(byIdReads(engine)).toEqual([BARE])
  })
})

const ID = "p10"
const XML = `<definitions><process id="${KEY}" name="Onboarding"><serviceTask id="check" name="Check"/></process></definitions>`

/** An instance on version 10's bare id with one open incident at its task. */
const instanceOnBareId: FakeRoutes = {
  ...definitions,
  [`GET /process-instance/${ID}`]: {
    body: { id: ID, definitionId: BARE, businessKey: "BK-10", suspended: false, ended: false },
  },
  [`GET /process-instance/${ID}/activity-instances`]: {
    body: { id: ID, activityId: KEY, childActivityInstances: [] },
  },
  [`GET /process-instance/${ID}/variables`]: { body: {} },
  "GET /incident": {
    body: [
      {
        id: "i1",
        processInstanceId: ID,
        processDefinitionId: BARE,
        incidentType: "failedJob",
        activityId: "check",
        rootCauseIncidentId: "i1",
        incidentTimestamp: "2026-12-10T09:00:00.000+0000",
      },
    ],
  },
  "GET /incident/count": { body: { count: 1 } },
  "GET /task/count": { body: { count: 0 } },
  [`GET /process-definition/${BARE}/xml`]: { body: { id: BARE, bpmn20Xml: XML } },
}

describe("an instance's view names its version (#348)", () => {
  it("on a bare id: the one its version read by id names, in its bar and its incidents' links", async () => {
    const { client, engine } = await engineWith(instanceOnBareId)

    const data = await buildInstanceDetailData(
      client,
      "engine-a",
      { processInstanceId: ID },
      { baseUrl: engine.baseUrl, provider: cibsevenProvider },
    )

    expect(data.definitionKey).toBe(KEY)
    expect(data.definitionVersion).toBe(10)
    expect(data.incidents[0]?.cockpitInstanceUrl).toContain(
      `/process/${KEY}/10/${ID}?tab=incidents`,
    )
    // The read that resolves its key names its version: one read.
    expect(byIdReads(engine)).toEqual([BARE])
  })

  it("on an id that names it: that version, without a read", async () => {
    const onNamed = {
      ...instanceOnBareId,
      [`GET /process-instance/${ID}`]: {
        body: { id: ID, definitionId: NAMED, businessKey: null, suspended: false, ended: false },
      },
    }
    const { client, engine } = await engineWith(onNamed)

    const data = await buildInstanceDetailData(client, "engine-a", { processInstanceId: ID })

    expect(data.definitionVersion).toBe(9)
    expect(byIdReads(engine)).toEqual([])
  })
})
