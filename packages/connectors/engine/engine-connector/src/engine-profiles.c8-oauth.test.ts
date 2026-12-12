/**
 * A person's login on a Camunda 8 profile (`auth.type` oauth): the profile format takes it, Pulse
 * for VS Code and the CLI sign a person in with it (owner decision 2026-12-12), and this server
 * refuses such a profile on its own by name, since it signs in to a cluster as itself, with one
 * client for every caller (W5 of #842): listed under `refused` with why, said at boot, a call to
 * it ENGINE_PROFILE_REFUSED, while the other engines run.
 */
import { describe, expect, it } from "vitest"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { loadEngineProfiles } from "./engine-profiles.js"
import { engineModule } from "./module.js"
import { ENGINE_LIST_ENGINES, ENGINE_STATUS } from "./tool-names.js"

const WHY =
  "This server cannot sign in to a Camunda 8 engine with oauth, a person's login, which Pulse for VS Code and the CLI take: it signs in there with none, basic or clientCredentials, whose tokens it gets itself."

const CLUSTER = "https://camunda.example.com/v2"
const ISSUER = "https://login.example.com/realms/camunda"
const LOGIN = { type: "oauth", issuer: ISSUER, clientId: "pulse", audience: "orchestration-api" }

/** ENGINES_JSON with a Camunda 7 profile `shop` and the Camunda 8 profile `cluster`. */
function envOf(cluster: Record<string, unknown> = {}): NodeJS.ProcessEnv {
  return {
    ENGINES_JSON: JSON.stringify({
      profiles: {
        shop: { url: "https://shop.example.com/engine-rest" },
        cluster: { url: CLUSTER, flavor: "camunda8", auth: LOGIN, ...cluster },
      },
    }),
  }
}

function boot() {
  const config = engineModule.configFromEnv(envOf())
  const recording = recordingModuleServer()
  engineModule.createPlugin({ ...config, toolset: "operations" }).register(recording.server)
  return async (name: string, args: Record<string, unknown> = {}): Promise<string> => {
    const result = await recording.tool(name).call(args)
    return result.content.map((part) => ("text" in part ? part.text : "")).join("")
  }
}

/** The reason the model reads of the refused cluster. */
function reasonOf(cluster: Record<string, unknown>): string {
  const { engines, refused } = loadEngineProfiles(envOf(cluster))
  expect(engines.map(({ id }) => id)).toEqual(["shop"])
  expect(refused.map(({ id }) => id)).toEqual(["cluster"])
  return refused[0].reason
}

describe("a Camunda 8 profile with a person's login on this server", () => {
  it("is listed under refused with why, the other engine served", async () => {
    const list = JSON.parse(await boot()(ENGINE_LIST_ENGINES)) as {
      engines: Array<{ id: string }>
      refused: Array<{ id: string; reason: string }>
    }
    expect(list.engines.map(({ id }) => id)).toEqual(["shop"])
    expect(list.refused).toEqual([{ id: "cluster", reason: WHY }])
  })

  it("is said at boot, a server with OAuth and a profile that writes alike", () => {
    const warning = `Profile "cluster" (ENGINES_JSON) is refused: ${WHY} A call to this engine fails with that reason; the other engines run.`
    expect(engineModule.bootWarnings(envOf())).toContain(warning)
    const writes = engineModule.bootWarnings(envOf({ readOnly: false }), { authenticated: true })
    expect(writes).toContain(warning)
  })

  it("fails a call naming it with ENGINE_PROFILE_REFUSED", async () => {
    expect(await boot()(ENGINE_STATUS, { engine: "cluster" })).toBe(
      `[ENGINE_PROFILE_REFUSED] Engine "cluster" is configured, but its profile cannot be used: ${WHY} Ask whoever runs this server to fix it.`,
    )
  })

  it("adds the clear-text refusal for a cluster over plain http beyond this machine", () => {
    expect(reasonOf({ url: "http://camunda.example.com/v2" })).toBe(
      `${WHY} url is plain http:// to a host beyond this machine, so the cluster's credentials would travel unencrypted: use https://.`,
    )
  })

  it("refuses by name alone where the server would never ask the issuer or read the secret", () => {
    const auth = {
      ...LOGIN,
      issuer: "http://login.example.com/realms/camunda",
      clientSecretEnv: "ENGINE_SECRET_C8_LOGIN",
    }
    expect(reasonOf({ auth })).toBe(WHY)
  })
})
