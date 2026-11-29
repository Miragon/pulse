import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { clusterWorld } from "./engine-goldens/c8-cluster-world.js"
import {
  type EngineAnswer,
  type FakeC8Cluster,
  startC8Cluster,
} from "./engine-goldens/fake-c8-cluster.js"

/**
 * A version's diagram on a Camunda 8 cluster for the model and a page (a Claude artifact's process
 * screen, templates/claude-artifact): `engine_get_process_definition_xml` reads the cluster
 * through the engine contract and the one XML cache, as the XML feed every diagram of the views
 * draws from does, over the real boot with a camunda8 profile of the client credentials grant
 * against a loopback cluster and token endpoint. The cluster's world (a copy held equal to the C8
 * adapter's) serves no diagram, so here one version also answers its XML, as a cluster does; for
 * another the tool says the cluster's own answer, as the feed does (dialect-refusal.e2e.test.ts).
 */

/** The version whose diagram the cluster serves, and its XML as a cluster answers it. */
const SERVED = "2251799813685326"
const XML =
  '<?xml version="1.0" encoding="UTF-8"?><bpmn:definitions ' +
  'xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="t">' +
  '<bpmn:process id="pulse-order" name="Order fulfillment" isExecutable="true">' +
  '<bpmn:serviceTask id="charge-payment" name="Charge payment"/></bpmn:process></bpmn:definitions>'

/** The world, and the served version's XML at its path. */
const servingDiagram: EngineAnswer = (request) =>
  request.method === "GET" && request.target === `/v2/process-definitions/${SERVED}/xml`
    ? { raw: XML, contentType: "text/xml" }
    : clusterWorld(request)

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

describe("a version's diagram XML on a Camunda 8 cluster", () => {
  let c8: FakeC8Cluster
  let server: BootedServer

  beforeAll(async () => {
    c8 = await startC8Cluster(servingDiagram)
    server = await bootServer({
      env: {
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({ profiles: { c8: c8.profile("ENGINE_SECRET_C8_CLIENT") } }),
        ENGINE_SECRET_C8_CLIENT: "s3cret-of-the-client",
      },
    })
  })

  afterAll(async () => {
    await server?.close()
    await c8?.close()
  })

  it("is listed for the model on the read-only floor of a server of the cluster alone", async () => {
    const { tools } = await server.client.listTools()
    const tool = tools.find(({ name }) => name === "engine_get_process_definition_xml")
    expect(tool?.annotations?.readOnlyHint).toBe(true)
    expect(tool?.inputSchema.properties?.engine).toMatchObject({ enum: ["c8"] })
  })

  it("gives the version's XML the cluster serves, read once for it and the XML feed", async () => {
    const args = { engine: "c8", processDefinitionId: SERVED }
    const result = await server.client.callTool({
      name: "engine_get_process_definition_xml",
      arguments: args,
    })
    expect(result.isError).toBeFalsy()
    expect(result.structuredContent).toEqual({ id: SERVED, bpmn20Xml: XML })
    const feed = await server.client.callTool({ name: "engine_bpmn_xml_data", arguments: args })
    // A feed answers in its text alone (buildDataFeedResult).
    expect(JSON.parse(textOf(feed))).toEqual({ processDefinitionId: SERVED, bpmnXml: XML })
    const asked = c8.cluster.requests.filter(({ target }) => target.endsWith(`/${SERVED}/xml`))
    expect(asked).toHaveLength(1)
  })

  it("asks the cluster for the version's XML and words its answer as the XML feed does", async () => {
    const args = { engine: "c8", processDefinitionId: "2251799813685324" }
    const result = await server.client.callTool({
      name: "engine_get_process_definition_xml",
      arguments: args,
    })
    const feed = await server.client.callTool({ name: "engine_bpmn_xml_data", arguments: args })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(
      "[misconfigured] [404 Not Found] No endpoint GET /v2/process-definitions/2251799813685324/xml. " +
        "(engine c8) The profile's url must be the REST root of the cluster and end in /v2.",
    )
    expect(textOf(result)).toBe(textOf(feed))
    const asked = c8.cluster.requests.map(({ method, target }) => `${method} ${target}`)
    expect(asked).toContain("GET /v2/process-definitions/2251799813685324/xml")
    expect(asked.every((line) => line.includes(" /v2/"))).toBe(true)
    expect(
      c8.cluster.requests.every(({ authorization }) => authorization === "Bearer c8-access-token"),
    ).toBe(true)
  })
})
