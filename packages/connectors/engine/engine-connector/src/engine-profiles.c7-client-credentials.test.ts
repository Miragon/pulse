/**
 * Client credentials on a Camunda 7 profile (#929): the profile format takes them, Pulse for VS
 * Code, Pulse for Orca and the CLI sign in with them, and this server refuses such a profile on
 * its own by name (owner decision 2026-12-11), listed under `refused` with why, a call to it
 * ENGINE_PROFILE_REFUSED, while the other engines run.
 */
import { describe, expect, it } from "vitest"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "./module.js"
import { ENGINE_LIST_ENGINES, ENGINE_STATUS } from "./tool-names.js"

const WHY =
  "This server cannot sign in to an engine of the Camunda 7 REST API with clientCredentials, which Pulse for VS Code, Pulse for Orca and the CLI take: it signs in there with none, basic, bearer or passthrough."

const PROFILES = {
  profiles: {
    shop: { url: "https://shop.example.com/engine-rest" },
    entra: {
      url: "https://seven.example.com/engine-rest",
      flavor: "cibseven",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: "https://login.example.com/oauth2/v2.0/token",
        clientId: "pulse",
        clientSecretEnv: "ENGINE_SECRET_ENTRA",
      },
    },
  },
}

function boot() {
  const config = engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify(PROFILES),
    ENGINE_SECRET_ENTRA: "s3cret-of-the-client",
  })
  const recording = recordingModuleServer()
  engineModule.createPlugin({ ...config, toolset: "operations" }).register(recording.server)
  return async (name: string, args: Record<string, unknown> = {}): Promise<string> => {
    const result = await recording.tool(name).call(args)
    return result.content.map((part) => ("text" in part ? part.text : "")).join("")
  }
}

describe("a Camunda 7 profile with client credentials on this server", () => {
  it("is listed under refused with why, the other engine served", async () => {
    const list = JSON.parse(await boot()(ENGINE_LIST_ENGINES)) as {
      engines: Array<{ id: string }>
      refused: Array<{ id: string; reason: string }>
    }
    expect(list.engines.map(({ id }) => id)).toEqual(["shop"])
    expect(list.refused).toEqual([{ id: "entra", reason: WHY }])
  })

  it("fails a call naming it with ENGINE_PROFILE_REFUSED, never sending its secret anywhere", async () => {
    const answer = await boot()(ENGINE_STATUS, { engine: "entra" })
    expect(answer).toBe(
      `[ENGINE_PROFILE_REFUSED] Engine "entra" is configured, but its profile cannot be used: ${WHY} Ask whoever runs this server to fix it.`,
    )
    expect(answer).not.toContain("s3cret")
  })
})
