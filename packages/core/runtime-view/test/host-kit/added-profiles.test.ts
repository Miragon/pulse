import { PROFILE_FIXTURES } from "@miragon/pulse-profile/testing"
import { describe, expect, test } from "vitest"
import type { SetupProfile } from "../../src/host-kit/connections/engine-setup.js"
import { ProjectFileEdit } from "../../src/host-kit/connections/project-file-edit.js"
import { SaasSetup } from "../../src/host-kit/connections/setup/saas-setup.js"
import { SelfManagedSetup } from "../../src/host-kit/connections/setup/self-managed-setup.js"

const FIXTURE = "camunda8-added-profiles"
const TAKEN: ReadonlySet<string> = new Set()
const SAAS = new SaasSetup(TAKEN)
const SELF_MANAGED = new SelfManagedSetup(TAKEN)
const ADDED: readonly (readonly [string, SetupProfile])[] = [
  [
    "saas-bru-2",
    SAAS.profileOf({
      region: "bru-2",
      clusterId: "12345678-90AB-cdef-1234-567890abcdef",
      clientId: "client",
      clientSecret: "secret",
      audience: "zeebe.camunda.io",
    }),
  ],
  [
    "c8-open",
    SELF_MANAGED.profileOf({
      url: "http://localhost:18088/v2",
      operateUrl: "http://localhost:18088/operate",
      login: "none",
    }),
  ],
  [
    "c8-basic",
    SELF_MANAGED.profileOf({
      url: "https://camunda.example.com/v2/",
      operateUrl: "",
      login: "basic",
      username: "reader",
      password: "secret",
    }),
  ],
  [
    "c8-oidc",
    SELF_MANAGED.profileOf({
      url: "https://camunda.example.com/v2",
      operateUrl: "https://camunda.example.com/operate",
      login: "oidc",
      tokenEndpoint: "https://keycloak.example.com/realms/camunda/protocol/openid-connect/token",
      audience: "camunda",
      scopes: "api://camunda/.default",
      clientId: "pulse",
      clientSecret: "secret",
    }),
  ],
]

function textOf(file: unknown): string {
  return `${JSON.stringify(file, undefined, 2)}\n`
}

describe("the profiles Add Engine appends", () => {
  test("are byte for byte the shared fixture, which the CLI's parser and the JSON Schema check", () => {
    const fixture = PROFILE_FIXTURES.find((each) => each.name === FIXTURE)
    const start = textOf({
      $schema: "https://unpkg.com/@miragon/pulse-profile/schema/pulse.schema.json",
      defaultProfile: "local",
      profiles: { local: { url: "http://localhost:8080/engine-rest" } },
    })

    const written = ADDED.reduce((current, [name, profile]) => {
      const edition = ProjectFileEdit.withProfile(current, { name, profile })
      if ("problem" in edition) {
        throw new Error(`${name}: ${edition.problem}`)
      }
      return edition.text
    }, start)

    expect(fixture?.schema).toBe(true)
    expect(written).toBe(fixture?.text)
  })

  test("never hold a client ID, a username or a secret", () => {
    expect(JSON.stringify(ADDED)).not.toMatch(/secret|"pulse"|"client"|reader/)
  })
})
