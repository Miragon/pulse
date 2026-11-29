import { describe, expect, test } from "vitest"
import type { SetupValues } from "../../src/host-kit/connections/engine-setup.js"
import { SaasSetup } from "../../src/host-kit/connections/setup/saas-setup.js"
import { SelfManagedSetup } from "../../src/host-kit/connections/setup/self-managed-setup.js"
import { SetupDraft } from "../../src/host-kit/connections/setup-draft.js"

const PATH = "/work/.pulse.json"
const CLUSTER = "12345678-90ab-cdef-1234-567890abcdef"
const SAAS: SetupValues = {
  region: "bru-2",
  clusterId: CLUSTER,
  clientId: "client-id",
  clientSecret: "s3cret",
  audience: "zeebe.camunda.io",
  name: "saas-bru-2",
  environment: "test",
}
const BASIC: SetupValues = {
  url: "http://camunda.example.com/v2",
  operateUrl: "",
  login: "basic",
  username: "reader",
  password: "reader-password",
  name: "c8-camunda",
  environment: "",
}
const saas = { setup: new SaasSetup(new Set()), values: SAAS }
const basic = { setup: new SelfManagedSetup(new Set()), values: BASIC }

describe("a drafted engine", () => {
  test("is the file's new text, the engine Pulse reads from it, its login and its environment", () => {
    const prepared = SetupDraft.prepare({ path: PATH, text: '{"profiles":{}}' }, saas)

    expect(prepared).toMatchObject({
      target: {
        name: "saas-bru-2",
        engine: "c8",
        endpoint: `https://bru-2.api.camunda.io/${CLUSTER}/v2`,
        webUiUrl: `https://bru-2.api.camunda.io/${CLUSTER}/operate`,
        auth: {
          kind: "clientCredentials",
          tokenEndpoint: "https://login.cloud.camunda.io/oauth/token",
          audience: "zeebe.camunda.io",
        },
        source: { kind: "file", path: PATH },
      },
      login: { identity: "client-id", secret: "s3cret" },
      environment: "test",
    })
    expect("text" in prepared && prepared.text).not.toContain("s3cret")
    expect("text" in prepared && prepared.text).not.toContain("client-id")
  })

  test("carries no login and no environment when the setup has none", () => {
    const open = { ...basic, values: { ...BASIC, url: "http://localhost:18088/v2", login: "none" } }
    const prepared = SetupDraft.prepare({ path: PATH }, open)

    expect(prepared).not.toHaveProperty("login")
    expect(prepared).not.toHaveProperty("environment")
    expect(prepared).toHaveProperty("target.name", "c8-camunda")
  })

  test("refuses credentials over plain HTTP beyond this machine before anything is written", () => {
    expect(SetupDraft.prepare({ path: PATH }, basic)).toEqual({
      refused:
        "Pulse adds nothing to .pulse.json. c8-camunda would send basic credentials over plain HTTP. Use an https endpoint.",
    })
  })

  test("leaves a file that isn't JSON as it is", () => {
    expect(SetupDraft.prepare({ path: PATH, text: "{ not json" }, saas)).toEqual({
      refused: "Pulse adds nothing to .pulse.json. The text is not valid JSON (line 1, column 3).",
    })
  })

  test("refuses a project file it couldn't read, saying what failed and what to check", () => {
    expect(SetupDraft.prepare({ path: PATH, unreadable: "NoPermissions" }, saas)).toEqual({
      refused:
        "Pulse adds nothing to .pulse.json. Reading it failed (NoPermissions): check that you may read the file and that its folder is reachable, then try again.",
    })
  })

  test("asks to rename a folder's project file of the former name instead of writing a second one", () => {
    expect(SetupDraft.prepare({ path: PATH, formerOnly: true }, saas)).toEqual({
      refused:
        "Pulse adds nothing to .pulse.json. This folder holds .pulse-cli.json: rename it to .pulse.json first, its content stays.",
    })
  })

  test("replaces the profile it wrote before, under a new name too", () => {
    const text =
      '{"profiles":{"saas-bru-2":{"url":"https://old.example.com/v2","flavor":"camunda8"}}}'
    const renamed = { ...saas, values: { ...SAAS, name: "saas" }, written: "saas-bru-2" }
    const prepared = SetupDraft.prepare({ path: PATH, text }, renamed)

    const file = "text" in prepared ? (JSON.parse(prepared.text) as { profiles: object }) : {}
    expect(prepared).toHaveProperty("target.name", "saas")
    expect(file).toEqual({ profiles: { saas: expect.anything() as unknown } })
  })

  test("says why Pulse can't read the profile it would write", () => {
    const tokens = { ...BASIC, url: "https://camunda.example.com/v2", login: "oidc" }
    const prepared = SetupDraft.prepare(
      { path: PATH },
      { ...basic, values: { ...tokens, tokenEndpoint: "https://login.example.com/token#x" } },
    )

    expect(prepared).toEqual({
      refused:
        'Pulse can\'t read the new profile. profile "c8-camunda": auth.tokenEndpoint must not contain a fragment.',
    })
  })
})
