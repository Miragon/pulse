import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { EngineLane } from "../../src/core/index.js"
import type { EngineAccess } from "../../src/core/protocol/index.js"
import { ConnectionBuilder } from "../../src/host-kit/connections/connection-builder.js"
import type { Credentials } from "../../src/host-kit/connections/connection.js"
import { EngineRoot } from "../../src/host-kit/connections/engine-root.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import { ProfileSource } from "../../src/host-kit/connections/profile-source.js"
import { TargetsParser } from "../../src/host-kit/connections/targets-parser.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import type { WritesSetting } from "../../src/host-kit/connections/write-policy.js"
import type { EngineAdapter, EngineCommands, EngineConnection } from "../../src/ports/index.js"
import { LOCAL_TARGET, OAUTH_LOGIN } from "./support/local-target.js"

const FILE = "/work/.pulse.json"
const USER_CONFIG = "/home/dev/.config/pulse-cli/config.json"
const WORDING = { setting: "the writes setting", enableOnRemote: "Allow writes on remote engines" }
const CLUSTER = { url: "https://camunda.example.com/v2", flavor: "camunda8" }
const SIGNED_IN: Credentials = {
  kind: "signedIn",
  tokens: {
    renewable: true,
    token: () => Promise.resolve("t"),
    rejected: () => Promise.resolve(false),
  },
  tokenEndpoint: "https://login.example.com/token",
  identity: "demo",
}
const BASIC: Credentials = { kind: "basic", username: "ops", password: "ops-secret" }
const CLIENT: Credentials = { kind: "clientCredentials", clientId: "pulse", clientSecret: "s" }
const NOTE = (name: string, file = ".pulse.json") =>
  `Read-only. ${name} in ${file} does not say "readOnly": false, and a profile of its flavor is read-only without it.`

const MAY_WRITE = [
  ["no login on this machine", { url: "http://localhost:8088/v2", flavor: "camunda8" }, undefined],
  ["a person's Basic login", { ...CLUSTER, auth: { type: "basic" } }, BASIC],
  [
    "a person's sign-in",
    { ...CLUSTER, auth: { type: "oauth", issuer: OAUTH_LOGIN.issuer, clientId: "pulse" } },
    SIGNED_IN,
  ],
] as const

class WritesWhereItsProfileDoes implements EngineAdapter {
  readonly bpmn = {} as EngineAdapter["bpmn"]
  readonly localEndpoint = LOCAL_TARGET.endpoint

  runtime(): ProcessRuntime {
    return {} as ProcessRuntime
  }

  commands(connection: EngineConnection): EngineCommands | undefined {
    return connection.readOnly === false ? { retryIncident: () => Promise.resolve() } : undefined
  }

  webUi(): undefined {
    return undefined
  }

  cli(): undefined {
    return undefined
  }
}

function targetOf(profile: object, source = ProfileSource.PROJECT): EngineTarget {
  const path = source.isUserConfig() ? USER_CONFIG : FILE
  const parsed = new TargetsParser(path, source).parse(
    JSON.stringify({ profiles: { c8: profile } }),
  )
  const [target] = parsed.targets
  if (target === undefined) {
    throw new Error(parsed.problems.map((problem) => problem.message).join(" "))
  }
  return target
}

function accessOf(
  target: EngineTarget,
  credentials: Credentials = { kind: "none" },
  writes: WritesSetting = "enabled",
): EngineAccess {
  const adapter = new WritesWhereItsProfileDoes()
  const root = EngineRoot.of({ c7: adapter, c8: adapter }, { local: "c7" })
  const builder = new ConnectionBuilder(root, new WriteAudit({ info: () => undefined }), WORDING)
  const connection = builder.build(target, credentials, "test", {
    writes,
    live: undefined,
    lane: new EngineLane(),
  })
  return connection.badge.access ?? { writable: false, note: "no access" }
}

describe("a cluster's profile that does not say whether it writes", () => {
  test.each(MAY_WRITE)(
    "with %s names the default of its flavor and the key that lets it write",
    (_login, profile, credentials) => {
      expect(accessOf(targetOf(profile), credentials)).toEqual({
        writable: false,
        note: NOTE("c8"),
      })
      expect(accessOf(targetOf({ ...profile, readOnly: false }), credentials).writable).toBe(true)
    },
  )

  test("with client credentials names the same, and, with remote writes on, a login once it writes", () => {
    const profile = {
      ...CLUSTER,
      auth: { type: "clientCredentials", tokenEndpoint: "https://login.example.com/token" },
    }

    expect(accessOf(targetOf(profile), CLIENT).note).toBe(NOTE("c8"))
    expect(accessOf(targetOf({ ...profile, readOnly: false }), CLIENT)).toEqual({
      writable: false,
      note: "Read-only. c8 needs a login before Pulse writes, so that the engine records who changed what.",
    })
  })

  test("names the file it comes from, also the CLI's user config", () => {
    const profile = { ...CLUSTER, auth: { type: "basic", username: "ops", password: "ops-secret" } }

    expect(accessOf(targetOf(profile, ProfileSource.USER_CONFIG), BASIC).note).toBe(
      NOTE("c8", "your CLI config"),
    )
  })

  test("still says first what keeps it from reading, such as a sign-in it waits for", () => {
    const profile = MAY_WRITE[2][1]

    expect(accessOf(targetOf(profile), { kind: "signedOut" }).note).toBe(
      "Read-only. Sign in to c8 first: Set credentials opens its login page in your browser.",
    )
  })
})

describe("a profile that says it is read-only", () => {
  test("on a cluster names the key that lets it write too", () => {
    expect(accessOf(targetOf({ ...MAY_WRITE[0][1], readOnly: true })).note).toBe(NOTE("c8"))
  })

  test("of a dialect that writes by default stays a read-only profile in its file", () => {
    const profile = { url: "http://localhost:8080/engine-rest", readOnly: true }

    expect(accessOf(targetOf(profile)).note).toBe(
      "Read-only. c8 is a read-only profile in .pulse.json.",
    )
  })
})

describe("a cluster's profile that does not say whether it writes, under the writes setting", () => {
  const basicCluster = { ...CLUSTER, auth: { type: "basic" } }

  test("names the setting first where it turns writes off, as a Camunda 7 profile does", () => {
    const engine = {
      url: "https://engine.example.com/engine-rest",
      auth: { type: "basic" },
      readOnly: true,
    }
    const off = {
      writable: false,
      note: "Read-only. Writes are turned off with the writes setting.",
    }

    expect(accessOf(targetOf(basicCluster), BASIC, "disabled")).toEqual(off)
    expect(accessOf(targetOf({ ...basicCluster, readOnly: false }), BASIC, "disabled")).toEqual(off)
    expect(accessOf(targetOf(engine), BASIC, "disabled")).toEqual(off)
  })

  test("beyond this machine with writes on this machine only names the key, then the setting", () => {
    expect(accessOf(targetOf(basicCluster), BASIC, "localOnly").note).toBe(NOTE("c8"))
    expect(accessOf(targetOf({ ...basicCluster, readOnly: false }), BASIC, "localOnly").note).toBe(
      "Read-only. Writes are on for engines on this machine (localhost) only. Allow writes on remote engines to allow them on c8.",
    )
  })

  test("on this machine with writes on this machine only names the key, then writes", () => {
    const local = MAY_WRITE[0][1]

    expect(accessOf(targetOf(local), undefined, "localOnly").note).toBe(NOTE("c8"))
    expect(accessOf(targetOf({ ...local, readOnly: false }), undefined, "localOnly").writable).toBe(
      true,
    )
  })
})
