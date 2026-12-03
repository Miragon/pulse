import { IncidentCauses, Verdicts } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { IncidentSearch } from "../../src/reading/incident-search.js"
import { clientWith, page } from "../support/fake-transport.js"
import { definition } from "../support/rows.js"

const WORKER_TRACE = [
  "java.lang.IllegalStateException: payment of order 4711 failed",
  "\tat io.miragon.shop.Worker.handle(Worker.java:42)",
  "Caused by: java.net.ConnectException: the card gateway is unreachable",
  "\tat io.miragon.shop.Gateway.connect(Gateway.java:7)",
].join("\n")

const SIGNATURE =
  "java.lang.illegalstateexception: payment of order <n> failed at io.miragon.shop.worker.handle(worker.java:<n>) caused by: java.net.connectexception: the card ga"

function failure(incidentKey: string, elementId: string, errorMessage: string) {
  return {
    incidentKey,
    processInstanceKey: `1${incidentKey}`,
    processDefinitionKey: "100",
    processDefinitionId: "order",
    elementId,
    errorType: "JOB_NO_RETRIES",
    errorMessage,
    creationTime: "2026-11-05T10:00:00.000Z",
    state: "ACTIVE",
    jobKey: `7${incidentKey}`,
  }
}

async function incidentsOf(rows: readonly unknown[]) {
  const { client } = clientWith([
    { route: "POST /incidents/search", answer: page(rows) },
    { route: "GET /process-definitions/100", answer: definition("100", "order", 4) },
  ])
  const search = new IncidentSearch(client, new DefinitionRefsCache(client))
  return (await search.search({}, { limit: 50 })).items
}

describe("the cause of a cluster's incident", () => {
  test("names the element and the cluster's own word for the type, over the worker's whole text", async () => {
    const [incident] = await incidentsOf([failure("7", "ChargePayment", WORKER_TRACE)])
    expect(incident && IncidentCauses.of(incident)).toEqual({
      elementId: "ChargePayment",
      type: "JOB_NO_RETRIES",
      signature: SIGNATURE,
      key: `ChargePayment::JOB_NO_RETRIES::${SIGNATURE}`,
    })
  })

  test("counts one worker's failure of two orders as one cause, another element apart", async () => {
    const incidents = await incidentsOf([
      failure("7", "ChargePayment", WORKER_TRACE),
      failure("8", "ChargePayment", WORKER_TRACE.replace("4711", "4712").replace(":42", ":43")),
      failure("9", "RenderLabel", WORKER_TRACE),
    ])
    expect(Verdicts.largestCause(incidents)).toMatchObject({
      cause: { elementId: "ChargePayment", type: "JOB_NO_RETRIES" },
      count: 2,
    })
  })
})
