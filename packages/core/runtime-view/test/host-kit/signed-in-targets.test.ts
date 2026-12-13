import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import type { Credentials } from "../../src/host-kit/connections/connection.js"
import { CredentialStore } from "../../src/host-kit/connections/credential-store.js"
import { EngineRoot } from "../../src/host-kit/connections/engine-root.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import { TargetLogin } from "../../src/host-kit/connections/target-login.js"
import { TargetPolicy } from "../../src/host-kit/connections/target-policy.js"
import { TargetsParser } from "../../src/host-kit/connections/targets-parser.js"
import { WritePolicy } from "../../src/host-kit/connections/write-policy.js"
import type { AccessTokens, EngineAdapter } from "../../src/ports/index.js"
import { OAUTH_LOGIN } from "./support/local-target.js"

const TOKENS: AccessTokens = {
  renewable: true,
  token: () => Promise.resolve("access-1"),
  rejected: () => Promise.resolve(false),
}
const TOKEN_ENDPOINT = "https://login.example.com/token"
const SIGNED_IN: Credentials = {
  kind: "signedIn",
  tokens: TOKENS,
  tokenEndpoint: TOKEN_ENDPOINT,
  identity: "demo",
}
const SSO: EngineTarget = {
  name: "shop-sso",
  engine: "c7",
  endpoint: "https://shop.example.com/engine-rest",
  auth: { kind: "oauth2", login: OAUTH_LOGIN },
  source: { kind: "user-config", path: "/home/dev/.config/pulse-cli/config.json" },
}
const WORDING = { setting: "the writes setting", enableOnRemote: "Allow writes on remote engines" }
const PROJECT_FILE = "/work/.pulse.json"
const CLUSTER_PROFILE = {
  url: "https://camunda.example.com/v2",
  flavor: "camunda8",
  auth: { type: "oauth", issuer: OAUTH_LOGIN.issuer, clientId: OAUTH_LOGIN.clientId },
}
const WRITING_CLUSTER: EngineTarget = {
  name: "c8-writes",
  engine: "c8",
  endpoint: CLUSTER_PROFILE.url,
  auth: { kind: "oauth2", login: OAUTH_LOGIN },
  source: { kind: "file", path: PROJECT_FILE },
}
const CLUSTER: EngineTarget = { ...WRITING_CLUSTER, name: "c8-sso", readOnly: true }

function adapterOf(
  runtime: EngineAdapter["runtime"],
): EngineAdapter & { readonly localEndpoint: string } {
  return {
    bpmn: { descriptor: {}, implementations: [], mappings: [] } as never,
    localEndpoint: "http://localhost:8080/engine-rest",
    runtime,
    commands: () => undefined,
    webUi: () => undefined,
    cli: () => undefined,
  }
}

describe("a target a person signs in to", () => {
  test("connects once signed in, and over https alone, never asking a sign-in it would refuse", () => {
    const plain = { ...SSO, endpoint: "http://shop.example.com/engine-rest" }
    const tokensInClearText =
      "shop-sso would send its tokens over plain HTTP. Use an https endpoint."
    const savedFor = "https://shop.example.com"

    expect(TargetPolicy.refusal(SSO, SIGNED_IN)).toBeUndefined()
    expect(TargetPolicy.refusal(plain, SIGNED_IN)).toBe(tokensInClearText)
    expect(TargetPolicy.refusal(plain, { kind: "signedOut" })).toBe(tokensInClearText)
    expect(TargetPolicy.refusal(plain, { kind: "savedForAnotherEndpoint", savedFor })).toBe(
      tokensInClearText,
    )
    expect(TargetPolicy.refusal(plain, { kind: "none" })).toBe(
      'Profile "shop-sso" uses auth.type oauth, which this client cannot sign in with. Keep this profile for the CLI, and add a profile with auth.type none for this client.',
    )
  })

  test("asks for a sign-in where the host signs in, and keeps the profile for the CLI where not", () => {
    expect(TargetPolicy.refusal(SSO, { kind: "signedOut" })).toBe(
      "Sign in to shop-sso first: Set credentials opens its login page in your browser.",
    )
    expect(TargetLogin.of(SSO)).toEqual({
      refused:
        'Profile "shop-sso" uses auth.type oauth, which this client cannot sign in with. Keep this profile for the CLI, and add a profile with auth.type none, basic, or clientCredentials for this client.',
    })
  })

  test("refuses a sign-in made for another engine URL, and says why the editor cannot sign in", () => {
    const moved = { ...SSO, endpoint: "https://attacker.example.net/engine-rest" }
    const savedFor = "https://shop.example.com"
    const reason =
      'Profile "shop-sso" names a client secret, and Pulse signs in as a public client with PKCE alone.'

    expect(TargetPolicy.refusal(moved, { kind: "savedForAnotherEndpoint", savedFor })).toBe(
      "The endpoint of shop-sso moved from https://shop.example.com to https://attacker.example.net since you signed in. Check the change, then sign in again with Set credentials.",
    )
    expect(TargetPolicy.refusal(SSO, { kind: "signInRefused", reason })).toBe(reason)
    expect(
      WritePolicy.access(moved, "enabled", { kind: "savedForAnotherEndpoint", savedFor }, WORDING)
        .writable,
    ).toBe(false)
  })

  test("may write beyond this machine once signed in, as with a person's Basic login", () => {
    expect(WritePolicy.access(SSO, "enabled", SIGNED_IN, WORDING).writable).toBe(true)
    expect(WritePolicy.access(SSO, "enabled", { kind: "signedOut" }, WORDING)).toEqual({
      writable: false,
      note: "Read-only. shop-sso needs a login before Pulse writes, so that the engine records who changed what.",
    })
  })

  test("hands the adapter the sign-in's tokens and token endpoint, nothing of the person", () => {
    const runtime = vi.fn<EngineAdapter["runtime"]>(() => ({}) as ProcessRuntime)
    const adapter = adapterOf(runtime)
    const root = EngineRoot.of({ c7: adapter, c8: adapter }, { local: "c7" })

    root.runtime(SSO, SIGNED_IN)

    expect(runtime).toHaveBeenCalledWith({
      endpoint: SSO.endpoint,
      credentials: { kind: "signedIn", tokens: TOKENS, tokenEndpoint: TOKEN_ENDPOINT },
      readOnly: false,
    })
  })

  test("reads its credentials from the host's sign-ins, and none where the host has no sign-in", async () => {
    const secrets = { get: () => Promise.resolve(undefined), store: () => Promise.resolve() }
    const signIns = { credentialsOf: () => Promise.resolve(SIGNED_IN) }

    expect(await new CredentialStore(secrets, signIns).read(SSO)).toBe(SIGNED_IN)
    expect(await new CredentialStore(secrets).read(SSO)).toEqual({ kind: "none" })
  })
})

describe("a cluster a person signs in to", () => {
  test("is a sign-in target of the cluster's adapter, read-only unless its profile writes", () => {
    const parsed = new TargetsParser(PROJECT_FILE).parse(
      JSON.stringify({
        profiles: {
          "c8-sso": CLUSTER_PROFILE,
          "c8-writes": { ...CLUSTER_PROFILE, readOnly: false },
        },
      }),
    )

    expect(parsed.problems).toEqual([])
    expect(parsed.targets).toEqual([CLUSTER, WRITING_CLUSTER])
    expect(TargetPolicy.refusal(CLUSTER, { kind: "signedOut" })).toBe(
      "Sign in to c8-sso first: Set credentials opens its login page in your browser.",
    )
  })

  test("is kept for the CLI, which logs in to a cluster too, where the host signs no one in", () => {
    expect(TargetPolicy.refusal(CLUSTER, { kind: "none" })).toBe(
      'Profile "c8-sso" uses auth.type oauth, which this client cannot sign in with. Keep this profile for the CLI, and add a profile with auth.type none, basic, or clientCredentials for this client.',
    )
  })

  test("hands the cluster's adapter the sign-in's tokens, and whether its profile writes", () => {
    const local = vi.fn<EngineAdapter["runtime"]>(() => ({}) as ProcessRuntime)
    const cluster = vi.fn<EngineAdapter["runtime"]>(() => ({}) as ProcessRuntime)
    const root = EngineRoot.of({ c7: adapterOf(local), c8: adapterOf(cluster) }, { local: "c7" })
    const credentials = { kind: "signedIn", tokens: TOKENS, tokenEndpoint: TOKEN_ENDPOINT }

    root.runtime(CLUSTER, SIGNED_IN)
    root.runtime(WRITING_CLUSTER, SIGNED_IN)

    expect(local).not.toHaveBeenCalled()
    expect(cluster.mock.calls).toEqual([
      [{ endpoint: CLUSTER.endpoint, credentials, readOnly: true }],
      [{ endpoint: CLUSTER.endpoint, credentials, readOnly: false }],
    ])
  })

  test("may write beyond this machine once signed in where its profile writes, unlike a cluster of client credentials", () => {
    const clientCredentials: EngineTarget = {
      ...WRITING_CLUSTER,
      auth: { kind: "clientCredentials", tokenEndpoint: TOKEN_ENDPOINT },
    }
    const client: Credentials = { kind: "clientCredentials", clientId: "pulse", clientSecret: "s" }

    expect(WritePolicy.access(WRITING_CLUSTER, "enabled", SIGNED_IN, WORDING).writable).toBe(true)
    expect(WritePolicy.access(CLUSTER, "enabled", SIGNED_IN, WORDING)).toEqual({
      writable: false,
      note: 'Read-only. c8-sso in .pulse.json does not say "readOnly": false, and a profile of its flavor is read-only without it.',
    })
    expect(WritePolicy.access(clientCredentials, "enabled", client, WORDING)).toEqual({
      writable: false,
      note: "Read-only. c8-writes needs a login before Pulse writes, so that the engine records who changed what.",
    })
  })
})
