/**
 * A profile's `readOnly` on the server (S1 of #842, owner decisions W3 and W5): the mapping keeps
 * it as written, `false` included, and every engine is read-only as the profile format's
 * `isReadOnly` says (the shared fixture read-only-by-dialect: a Camunda 7 profile writes unless it
 * says true, a cluster reads only unless it says false), a cluster that says false only on a server
 * with OAuth, which the boot hands the module; without one the boot warns why. Such a cluster
 * takes the contract's retry alone, the model's (#842 S5) and the cockpit's (S6).
 */

import { describe, expect, it, vi } from "vitest"
import { PROFILE_FIXTURES } from "@miragon/pulse-profile/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { z } from "zod"
import { loadEngineProfiles } from "./engine-profiles.js"
import { engineModule } from "./module.js"
import { createConfiguredEngineRegistry } from "./plugin.js"
import { ENGINE_WIDGET_ACTIONS_DATA } from "./tool-names.js"
import { feedPayload } from "./tools/test-support/feed-payload.js"

const FIXTURE = PROFILE_FIXTURES.find(({ name }) => name === "read-only-by-dialect")
const ENV = { ENGINES_JSON: FIXTURE?.text ?? "" }

/** Each engine's backend `readOnly`, by its id, as the server builds them. */
function readOnlyOf(authenticated: boolean): Record<string, boolean> {
  const { engines } = loadEngineProfiles(ENV)
  const registry = createConfiguredEngineRegistry({ engines, authenticated })
  return Object.fromEntries([...registry.backends].map(([id, { readOnly }]) => [id, readOnly]))
}

/** The engine module booted on `env`, with or without OAuth. */
function booted(authenticated: boolean, env: NodeJS.ProcessEnv = ENV) {
  const recording = recordingModuleServer()
  const config = { ...engineModule.configFromEnv(env), toolset: "admin" }
  engineModule.createPlugin(config, {}, { authenticated }).register(recording.server)
  return recording
}

describe("a profile's readOnly on the server", () => {
  it("is kept as written, false included", () => {
    const { engines } = loadEngineProfiles(ENV)
    expect(Object.fromEntries(engines.map(({ id, readOnly }) => [id, readOnly]))).toEqual({
      c7: undefined,
      "c7-read-only": true,
      "c7-writable": false,
      c8: undefined,
      "c8-read-only": true,
      "c8-writable": false,
    })
  })

  it("makes each engine read-only as the shared fixture says, on a server with OAuth", () => {
    expect(FIXTURE?.readOnly).toBeDefined()
    expect(readOnlyOf(true)).toEqual(FIXTURE?.readOnly)
  })

  it("keeps every cluster read-only on a server without OAuth, Camunda 7 as its profile says", () => {
    expect(readOnlyOf(false)).toEqual({ ...FIXTURE?.readOnly, "c8-writable": true })
  })
})

describe("a cluster whose profile says false", () => {
  it("is named at boot on a server without OAuth, why it stays read-only", () => {
    const warned = (authenticated: boolean) =>
      engineModule
        .bootWarnings(ENV, { authenticated })
        .filter((warning) => warning.includes('"readOnly": false'))
    expect(warned(false)).toEqual([
      '"c8-writable" says "readOnly": false, but this server has no OAuth, so it stays read-only: a Camunda 8 profile\'s "readOnly": false counts only on a server whose callers sign in.',
    ])
    expect(warned(true)).toEqual([])
    expect(engineModule.bootWarnings(ENV)).toEqual(
      engineModule.bootWarnings(ENV, { authenticated: false }),
    )
  })

  it("names every such cluster at once", () => {
    const profiles = {
      a: { url: "https://a.example/v2", flavor: "camunda8", readOnly: false },
      b: { url: "https://b.example/v2", flavor: "camunda8", readOnly: false },
    }
    const env = { ENGINES_JSON: JSON.stringify({ profiles }) }
    expect(engineModule.bootWarnings(env).filter((w) => w.includes("no OAuth"))).toEqual([
      '"a", "b" say "readOnly": false, but this server has no OAuth, so they stay read-only: a Camunda 8 profile\'s "readOnly": false counts only on a server whose callers sign in.',
    ])
  })

  // Its writes are the contract's: the retry of an incident (#842 S5), the cockpit's too (S6), the
  // change of a variable (S9) and, under admin, the cancel of an instance (S8). Their enums offer
  // every engine of both dialects, a read-only one too, so a call naming one hears why (owner
  // decision 2026-12-09); which engine takes them is the gate's word.
  it("takes the contract's writes alone, with OAuth, and the widgets' Camunda 7 writes stay off it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const listed = (authenticated: boolean) =>
      [...booted(authenticated).tools].map(([name, { config }]) => {
        const input = config.inputSchema
        const schema = input instanceof z.ZodType ? input : z.object(input as z.ZodRawShape)
        return [name, config.annotations, z.toJSONSchema(schema)] as const
      })
    const contract = new Set([
      "engine_retry_incident",
      "engine_change_variable",
      "engine_cancel_process_instance",
    ])
    const engines = (authenticated: boolean) =>
      listed(authenticated)
        .filter(([name]) => contract.has(name))
        .map(([, , schema]) => schema.properties?.engine)
    const others = (authenticated: boolean) =>
      listed(authenticated).filter(([name]) => !contract.has(name))
    expect(listed(true).length).toBeGreaterThan(40)
    expect(others(true)).toEqual(others(false))
    const offered = (...enumerated: string[]) => ({ type: "string", enum: enumerated })
    const every = offered("c7", "c7-read-only", "c7-writable", "c8", "c8-read-only", "c8-writable")
    expect(engines(true)).toEqual([...contract].map(() => every))
    expect(engines(false)).toEqual(engines(true))
    const gate = async (authenticated: boolean) =>
      feedPayload<{
        allowedActions: string[]
        readOnlyEngines: string[]
        unservedEngines: Record<string, string[]>
      }>(await booted(authenticated).tool(ENGINE_WIDGET_ACTIONS_DATA).call({}))
    // Without OAuth no cluster takes a write: as on a server of read-only clusters.
    expect(await gate(false)).toMatchObject({
      readOnlyEngines: ["c7-read-only", "c8", "c8-read-only", "c8-writable"],
      unservedEngines: {},
    })
    // With OAuth the cluster that says false takes the contract's writes alone.
    const { allowedActions, readOnlyEngines, unservedEngines } = await gate(true)
    expect(readOnlyEngines).toEqual(["c7-read-only", "c8", "c8-read-only"])
    expect(allowedActions).toEqual(expect.arrayContaining([...contract]))
    expect(Object.keys(unservedEngines)).toEqual(
      allowedActions.filter((action) => !contract.has(action)),
    )
    expect(new Set(Object.values(unservedEngines).flat())).toEqual(new Set(["c8-writable"]))
  })
})
