/** `pulse deploy` whose reads fail after a write: what was done is reported, then the error. */

import { describe, expect, it } from "vitest"
import { depsOf } from "../../test/support/engine-port.js"
import { engineError, fakeServer, gatewayTimeout, json } from "../../test/support/fake-fetch.js"
import { fakeRuntime } from "../../test/support/fake-runtime.js"
import { loadCatalog } from "../catalog/catalog.js"
import { deploy, type DeployOptions } from "./deploy.js"
import { deployText } from "./text-views.js"

const FILES = {
  "res/order.bpmn": '<bpmn:process id="order" isExecutable="true"/>',
  "res/approve.form": "{}",
}
const BASE: DeployOptions = { paths: ["res"], start: {}, variablesShown: false, dryRun: false }
const DEPLOYMENT = {
  id: "dep-2",
  name: "pulse-cli",
  deploymentTime: "2026-01-02T00:00:00.000+0000",
  deployedProcessDefinitions: {
    "order:4:y": { id: "order:4:y", key: "order", version: 4, resource: "order.bpmn" },
  },
}
const DEPLOYED = {
  deploymentId: "dep-2",
  name: "pulse-cli",
  changed: true,
  deploymentTime: DEPLOYMENT.deploymentTime,
}
const ORDER = {
  resource: "order.bpmn",
  status: "deployed",
  definitions: [{ type: "process", key: "order", version: 4, id: "order:4:y" }],
}
const START = "/process-definition/key/order/start"

function engine() {
  return fakeServer()
    .on("GET", "/deployment", json([]))
    .on("POST", "/deployment/create", json(DEPLOYMENT))
    .on(
      "GET",
      "/deployment/dep-2/resources",
      json(["order.bpmn", "approve.form"].map((name) => ({ id: `r-${name}`, name }))),
    )
    .on("POST", START, json({ id: "p9" }))
}

async function deployed(server: ReturnType<typeof engine>) {
  const deps = {
    ...depsOf(server.fetch),
    fs: fakeRuntime({ files: FILES }).fs,
    catalog: loadCatalog(),
  }
  const result = await deploy(deps, BASE)
  if (result.kind !== "view") throw new Error("expected a view")
  return result
}

describe("deploy when a read fails after a write", () => {
  it("reports the deployment its answer describes and starts nothing", async () => {
    const server = engine().on("GET", "/deployment/dep-2/resources", gatewayTimeout)
    const { view, failure } = await deployed(server)
    expect(view).toEqual({ ...DEPLOYED, resources: [ORDER] })
    expect(failure).toMatchObject({ code: "HTTP_SERVER_ERROR", details: { status: 504 } })
    // the read failed, not the deployment
    expect(failure?.details).not.toHaveProperty("mayHaveApplied")
    expect(server.requests.some((request) => request.path === START)).toBe(false)
  })

  it("names the started instance it cannot read", async () => {
    const gone = engineError(500, "ProcessEngineException", "database gone")
    const server = engine()
      .on("GET", "/process-instance/p9", gone)
      .on("GET", "/history/process-instance/p9", gone)
    const { view, failure } = await deployed(server)
    expect(view).toMatchObject({ ...DEPLOYED, instance: { id: "p9" } })
    expect(view.instance).toEqual({ id: "p9" })
    expect(failure).toMatchObject({ message: "HTTP 500 Internal Server Error: database gone" })
    expect(deployText(view, 80)).toMatch(/\n\nProcess instance {2}p9\n$/)
  })

  it("names no instance when the start itself has an unknown outcome", async () => {
    const { view, failure } = await deployed(engine().on("POST", START, gatewayTimeout))
    expect(view).toMatchObject(DEPLOYED)
    expect(view).not.toHaveProperty("instance")
    expect(failure?.details.mayHaveApplied).toBe(true)
    expect(failure?.details.hint).toContain("`pulse process-instance list`")
  })
})
