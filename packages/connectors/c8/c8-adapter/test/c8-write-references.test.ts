import { IncidentId, InstanceId } from "@miragon/pulse-engine-core"
import { EngineLane } from "@miragon/pulse-runtime-view/core"
import {
  ConnectionBuilder,
  EngineRoot,
  type EngineTarget,
  WriteAudit,
} from "@miragon/pulse-runtime-view/host-kit"
import type { EngineConnection } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { OperationReferences } from "../src/commands/operation-references.js"
import { C8Adapter } from "../src/index.js"
import { fakeCamundaRest, type RestRoute, TOPOLOGY } from "./support/fake-camunda-rest.js"

const ENDPOINT = "http://localhost:8088/v2"
const ADAPTERS_OWN = 2 ** 32 + 5
const NO_CONTENT = new Response(null, { status: 204 })
const OPEN_INCIDENT = {
  route: "GET /incidents/7",
  answer: {
    incidentKey: "7",
    processInstanceKey: "200",
    processDefinitionKey: "100",
    processDefinitionId: "pulse-order",
    elementId: "Activity_ChargePayment",
    errorType: "JOB_NO_RETRIES",
    errorMessage: "the card gateway is unreachable",
    state: "ACTIVE",
    creationTime: "2026-12-08T10:00:00.000Z",
    jobKey: "400",
  },
}
const RUNNING = {
  route: "GET /process-instances/200",
  answer: {
    processInstanceKey: "200",
    processDefinitionKey: "100",
    processDefinitionId: "pulse-order",
    processDefinitionVersion: 2,
    state: "ACTIVE",
    hasIncident: false,
    startDate: "2026-12-08T10:00:00.000Z",
  },
}
const JOB = "PATCH /jobs/400"
const RESOLUTION = "POST /incidents/7/resolution"
const VARIABLES = "PUT /element-instances/200/variables"
const CLUSTER: EngineTarget = {
  name: "c8-local",
  engine: "c8",
  endpoint: ENDPOINT,
  auth: { kind: "none" },
  source: { kind: "file", path: "/work/.pulse.json" },
}

class LocalCluster extends C8Adapter {
  readonly localEndpoint = ENDPOINT
}

function clusterOver(routes: readonly RestRoute[]) {
  const camunda = fakeCamundaRest(routes)
  const references = new OperationReferences((words) => words.fill(2048, 0, 1).fill(5, 1))
  const adapter = new LocalCluster(camunda.send, () => Date.now(), references)
  const lines: string[] = []
  const root = EngineRoot.of({ c7: adapter, c8: adapter }, { local: "c8" })
  const builder = new ConnectionBuilder(
    root,
    new WriteAudit({ info: (line) => lines.push(line) }),
    {
      setting: "the writes setting",
      enableOnRemote: "Allow writes on remote engines",
    },
  )
  const connection = builder.build(CLUSTER, { kind: "none" }, "local", {
    writes: "localOnly",
    live: undefined,
    lane: new EngineLane(),
  })
  return { camunda, connection, lines }
}

function sentReferences(camunda: ReturnType<typeof fakeCamundaRest>, route: string): unknown[] {
  return camunda
    .bodiesOf(route)
    .map((body) => (body as { readonly operationReference?: unknown }).operationReference)
}

function lineReference(line: string | undefined): number {
  return Number(/^\w+ ref=(\d+) engine=c8-local /.exec(line ?? "")?.[1])
}

describe("an editor's write on a cluster", () => {
  test("sends the reference its write line names, in both requests of a retry", async () => {
    const { camunda, connection, lines } = clusterOver([
      TOPOLOGY,
      OPEN_INCIDENT,
      { route: JOB, answer: NO_CONTENT },
      { route: RESOLUTION, answer: NO_CONTENT },
    ])

    await connection.commands?.retryIncident?.(IncidentId("7"))

    const reference = lineReference(lines[0])
    expect(lines).toEqual([
      `retryIncident ref=${String(reference)} engine=c8-local origin=http://localhost:8088 environment=local incident=7 result=done`,
    ])
    expect(sentReferences(camunda, JOB)).toEqual([reference])
    expect(sentReferences(camunda, RESOLUTION)).toEqual([reference])
    expect(reference).not.toBe(ADAPTERS_OWN)
  })

  test("sends a reference of its own with each write, the one its line names", async () => {
    const { camunda, connection, lines } = clusterOver([
      TOPOLOGY,
      RUNNING,
      { route: VARIABLES, answer: NO_CONTENT },
    ])
    const change = { name: "ledger", valueJson: "1" }

    await connection.commands?.setVariable?.(InstanceId("200"), change)
    await connection.commands?.setVariable?.(InstanceId("200"), change)

    const named = lines.map(lineReference)
    expect(sentReferences(camunda, VARIABLES)).toEqual(named)
    expect(new Set(named).size).toBe(2)
    expect(named).not.toContain(ADAPTERS_OWN)
  })

  test("keeps the adapter's own reference for a write no host kit hands one", async () => {
    const camunda = fakeCamundaRest([TOPOLOGY, RUNNING, { route: VARIABLES, answer: NO_CONTENT }])
    const references = new OperationReferences((words) => words.fill(2048, 0, 1).fill(5, 1))
    const writes: EngineConnection = {
      endpoint: ENDPOINT,
      credentials: { kind: "none" },
      readOnly: false,
    }
    const commands = new C8Adapter(camunda.send, () => Date.now(), references).commands(writes)

    await commands?.setVariable?.(InstanceId("200"), { name: "ledger", valueJson: "1" })
    await commands?.withOperationReference?.(42).setVariable?.(InstanceId("200"), {
      name: "ledger",
      valueJson: "1",
    })

    expect(sentReferences(camunda, VARIABLES)).toEqual([ADAPTERS_OWN, 42])
  })
})
