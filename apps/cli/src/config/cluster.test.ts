/**
 * What the CLI serves of each dialect (surface.ts) and a run that resolves a Camunda 8 cluster:
 * its default root `/v2`, every auth type an engine takes, a person's login too, and no process
 * engine, which a flag, a variable or a profile names in vain: CONFIG, never ignored; read-only
 * where nothing says `false`, as the profile format's `isReadOnly` reads a cluster's profile.
 */

import { describe, expect, it } from "vitest"
import { failure } from "../../test/support/failure.js"
import { parseConfigFile } from "./file.js"
import { resolveConfig } from "./resolve.js"
import { defaultUrlOf, storedDialect, surfaceOf } from "./surface.js"

describe("the surface of each dialect", () => {
  it("serves the five auth types on both, any engine on Camunda 7 and none on a cluster", () => {
    expect(surfaceOf("c7")).toEqual({
      dialects: ["c7"],
      authTypes: ["none", "basic", "oauth", "bearer", "clientCredentials"],
      urlRequired: false,
      defaultEngineOnly: false,
      refusedKeys: [],
    })
    expect(surfaceOf("c8")).toEqual({
      dialects: ["c8"],
      authTypes: ["none", "basic", "oauth", "bearer", "clientCredentials"],
      urlRequired: false,
      defaultEngineOnly: true,
      refusedKeys: [],
    })
  })

  it("roots an engine at /engine-rest and a cluster at /v2, and reads a stored profile's dialect", () => {
    expect(
      ["operaton", "cibseven", "camunda7"].map((flavor) => defaultUrlOf(flavor as "camunda7")),
    ).toEqual(Array(3).fill("http://localhost:8080/engine-rest"))
    expect(defaultUrlOf("camunda8")).toBe("http://localhost:8080/v2")
    expect([
      storedDialect(undefined),
      storedDialect({}),
      storedDialect({ flavor: "camunda8" }),
    ]).toEqual(["c7", "c7", "c8"])
  })
})

describe("a run on a cluster", () => {
  it("takes its default root, the default engine and none, Basic or a bearer token", () => {
    expect(resolveConfig({ flavor: "camunda8" }, {}, undefined)).toMatchObject({
      url: "http://localhost:8080/v2",
      flavor: "camunda8",
      auth: { type: "none" },
    })
    const env = { PULSE_CLI_FLAVOR: "camunda8", PULSE_CLI_ENGINE: "default" }
    expect(
      resolveConfig({ auth: "basic", authUser: "demo", authPassword: "pw" }, env, undefined),
    ).toMatchObject({ engine: "default", auth: { type: "basic" } })
    expect(resolveConfig({ auth: "bearer", authToken: "tok" }, env, undefined)).toMatchObject({
      auth: { type: "bearer" },
    })
  })

  it("refuses a process engine from the environment and from a profile of another flavor", () => {
    const byEnv = failure(() =>
      resolveConfig({}, { PULSE_CLI_FLAVOR: "camunda8", PULSE_CLI_ENGINE: "other" }, undefined),
    )
    expect([byEnv.code, byEnv.message]).toEqual([
      "CONFIG",
      'A Camunda 8 cluster has no process engine "other" (from PULSE_CLI_ENGINE)',
    ])
    const file = parseConfigFile(
      JSON.stringify({
        profiles: {
          local: {
            engine: "other",
            auth: { type: "oauth", issuer: "https://login.example.com", clientId: "pulse" },
          },
        },
      }),
      "/home/me/config.json",
    )
    const turned = failure(() => resolveConfig({ profile: "local", flavor: "camunda8" }, {}, file))
    expect(turned.message).toBe(
      'A Camunda 8 cluster has no process engine "other" (from the profile)',
    )
  })

  it("reads only unless a flag, a variable or the profile says otherwise, as the format's default", () => {
    const readOnly = (flags: object, env: Record<string, string> = {}) => {
      const { readOnly, sources } = resolveConfig(flags, env, undefined)
      return [readOnly, sources.readOnly]
    }
    expect(readOnly({ flavor: "camunda8" })).toEqual([true, "default"])
    expect(readOnly({ flavor: "camunda8" }, { PULSE_CLI_READ_ONLY: "false" })).toEqual([
      false,
      "env",
    ])
    expect(readOnly({})).toEqual([false, "default"])
  })

  it("leaves an engine of the Camunda 7 REST API its process engines", () => {
    const env = { PULSE_CLI_ENGINE: "other" }
    expect(resolveConfig({}, env, undefined)).toMatchObject({ engine: "other", flavor: "camunda7" })
  })
})
