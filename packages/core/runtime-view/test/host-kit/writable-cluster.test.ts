import { IncidentId, type IncidentRetries, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { EngineLane } from "../../src/core/index.js"
import { ConnectionBuilder } from "../../src/host-kit/connections/connection-builder.js"
import type { Credentials } from "../../src/host-kit/connections/connection.js"
import { EngineRoot } from "../../src/host-kit/connections/engine-root.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import type { WritesSetting } from "../../src/host-kit/connections/write-policy.js"
import type {
  EngineAdapter,
  EngineCommands,
  EngineConnection,
  IncidentRetryRule,
} from "../../src/ports/index.js"
import { LOCAL_TARGET, OAUTH_LOGIN } from "./support/local-target.js"

const WORDING = { setting: "the writes setting", enableOnRemote: "Allow writes on remote engines" }
const LOGIN: Credentials = { kind: "basic", username: "ops", password: "ops-secret" }
const CLIENT: Credentials = { kind: "clientCredentials", clientId: "pulse", clientSecret: "s" }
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

const PROD: EngineTarget = {
  ...LOCAL_TARGET,
  name: "c8-prod",
  engine: "c8",
  endpoint: "https://camunda.example.com/v2",
  auth: { kind: "basic" },
  source: { kind: "file", path: "/work/.pulse.json" },
}
const PROD_CLIENT: EngineTarget = {
  ...PROD,
  auth: { kind: "clientCredentials", tokenEndpoint: "https://login.example.com/token" },
}
const PROD_SIGN_IN: EngineTarget = { ...PROD, auth: { kind: "oauth2", login: OAUTH_LOGIN } }
const LOCAL_CLUSTER: EngineTarget = { ...PROD, endpoint: "http://localhost:8088/v2" }
const TAKES = (incidentType: string) => incidentType.endsWith("_NO_RETRIES")

class ClusterAdapter implements EngineAdapter {
  readonly bpmn = {} as EngineAdapter["bpmn"]
  readonly localEndpoint = LOCAL_TARGET.endpoint
  readonly asked: EngineConnection[] = []

  runtime(): ProcessRuntime {
    return {} as ProcessRuntime
  }

  commands(connection: EngineConnection): EngineCommands | undefined {
    this.asked.push(connection)
    const retries: IncidentRetries & IncidentRetryRule = {
      retryIncident: () => Promise.resolve(),
      retriesIncidentType: TAKES,
    }
    return connection.readOnly === false ? retries : undefined
  }

  webUi(): undefined {
    return undefined
  }

  cli(): undefined {
    return undefined
  }
}

function connect(target: EngineTarget, credentials: Credentials, writes: WritesSetting) {
  const cluster = new ClusterAdapter()
  const root = EngineRoot.of({ c7: new ClusterAdapter(), c8: cluster }, { local: "c7" })
  const builder = new ConnectionBuilder(root, new WriteAudit({ info: () => undefined }), WORDING)
  const connection = builder.build(target, credentials, "test", {
    writes,
    live: undefined,
    lane: new EngineLane(),
  })
  return { cluster, connection }
}

describe("a cluster whose adapter answers the retry port where its profile writes", () => {
  test("is told whether the target's profile writes, with or without a login", () => {
    const writable = connect(PROD, LOGIN, "enabled").cluster
    const readOnly = connect({ ...PROD, readOnly: true }, LOGIN, "enabled").cluster

    expect(writable.asked.map(({ readOnly: only }) => only)).toEqual([false, false])
    expect(readOnly.asked.map(({ readOnly: only }) => only)).toEqual([true, false])
  })

  test("offers the retry alone on a remote cluster a person signs in to with Basic", () => {
    const { connection } = connect(PROD, LOGIN, "enabled")

    expect(connection.badge.access).toEqual({
      writable: true,
      note: "Pulse may retry incidents on c8-prod. Turn this off with the writes setting.",
    })
    expect(connection.commands).toHaveProperty("retryIncident")
    expect(connection.commands).not.toHaveProperty("setVariable")
  })

  test("keeps the adapter's rule of which incidents its retry takes, beside the audited retry", async () => {
    const { connection } = connect(PROD, LOGIN, "enabled")

    expect(connection.commands?.retriesIncidentType).toBe(TAKES)
    await expect(connection.commands?.retryIncident?.(IncidentId("7"))).resolves.toBeUndefined()
  })

  test("writes nothing on a remote cluster signed in with client credentials, which is no person's login", () => {
    const { connection } = connect(PROD_CLIENT, CLIENT, "enabled")

    expect(connection.commands).toBeUndefined()
    expect(connection.badge.access).toEqual({
      writable: false,
      note: "Read-only. c8-prod needs a login before Pulse writes, so that the engine records who changed what.",
    })
  })

  test("offers the retry on a remote cluster a person signs in to, naming who writes", () => {
    const { connection } = connect(PROD_SIGN_IN, SIGNED_IN, "enabled")

    expect(connection.badge.access).toEqual({
      writable: true,
      note: "Pulse may retry incidents on c8-prod. Turn this off with the writes setting.",
    })
    expect(connection.commands).toHaveProperty("retryIncident")
    expect(connection.identity).toBe("demo")
  })

  test("writes nothing on a remote cluster before its sign-in", () => {
    const { connection } = connect(PROD_SIGN_IN, { kind: "signedOut" }, "enabled")

    expect(connection.commands).toBeUndefined()
    expect(connection.badge.access).toEqual({
      writable: false,
      note: "Read-only. c8-prod needs a login before Pulse writes, so that the engine records who changed what.",
    })
  })

  test("writes on a cluster on this machine without a login, as on Camunda 7", () => {
    const { connection } = connect(LOCAL_CLUSTER, { kind: "none" }, "localOnly")

    expect(connection.badge.access?.writable).toBe(true)
    expect(connection.commands).toHaveProperty("retryIncident")
  })

  test("stays read-only where its profile is, naming the key that lets it write", () => {
    const { connection } = connect({ ...PROD, readOnly: true }, LOGIN, "enabled")

    expect(connection.commands).toBeUndefined()
    expect(connection.badge.access).toEqual({
      writable: false,
      note: 'Read-only. c8-prod in .pulse.json does not say "readOnly": false, and a profile of its flavor is read-only without it.',
    })
  })
})
