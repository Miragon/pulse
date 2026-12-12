/**
 * `pulse config set|unset|show` on a Camunda 8 profile of the user's config file through `run()`:
 * the settings of its client credentials change one by one and `config show` masks the secret,
 * they never stand beside an Authorization header, a person's login is stored as on Camunda 7,
 * no edit gives it an auth type its flavor does not take (the MCP server's passthrough), and the
 * way out of the MCP server's passthrough leads to a profile the CLI uses.
 */

import { describe, expect, it } from "vitest"
import { ISSUER } from "../../../test/support/fake-idp.js"
import { CONFIG_PATH, execute, fakeRuntime, fileText } from "../../../test/support/fake-runtime.js"
import { run } from "../run.js"

const C8_URL = "https://c8.example.com/v2"

const PROFILES = {
  profiles: {
    c8: {
      url: C8_URL,
      flavor: "camunda8",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: "https://login.example.com/oauth/token",
        audience: "zeebe-api",
      },
    },
    open: { url: C8_URL, flavor: "camunda8" },
    headed: { url: C8_URL, flavor: "camunda8", headers: { Authorization: "Bearer abc" } },
    login: { url: C8_URL, flavor: "camunda8", auth: { type: "oauth", issuer: ISSUER } },
    gateway: { url: "http://engine:8080/engine-rest", auth: { type: "passthrough" } },
  },
}
const TEXT = `${JSON.stringify(PROFILES, null, 2)}\n`

async function cli(
  args: readonly string[],
  runtime = fakeRuntime({ files: { [CONFIG_PATH]: TEXT } }),
) {
  runtime.stdout.chunks.length = 0
  runtime.stderr.chunks.length = 0
  const result = await execute(run, args, runtime)
  return { ...result, file: fileText(runtime, CONFIG_PATH) }
}

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

describe("config set and unset on a Camunda 8 profile", () => {
  it("edits its client credentials one setting at a time", async () => {
    const runtime = fakeRuntime({ files: { [CONFIG_PATH]: TEXT } })
    const set = await cli(
      ["config", "set", "c8", "--oauth-client-secret-env", "C8_SECRET"],
      runtime,
    )
    expect(set.code).toBe(0)
    const unset = await cli(["config", "unset", "c8", "audience"], runtime)
    expect(unset.code).toBe(0)
    expect(JSON.parse(unset.file ?? "{}")).toMatchObject({
      profiles: {
        c8: {
          auth: {
            type: "clientCredentials",
            tokenEndpoint: "https://login.example.com/oauth/token",
            clientSecretEnv: "C8_SECRET",
          },
        },
      },
    })
  })

  it("masks the client secret in config show, its value only with --show-secrets", async () => {
    const runtime = fakeRuntime({
      files: { [CONFIG_PATH]: TEXT },
      env: {
        PULSE_CLI_OAUTH_CLIENT_ID: "pulse-reader",
        PULSE_CLI_OAUTH_CLIENT_SECRET: "reader-secret",
      },
    })
    const shown = await cli(["config", "show", "--profile", "c8", "-o", "json"], runtime)
    expect(shown.code).toBe(0)
    expect(shown.stdout).not.toContain("reader-secret")
    const values = (JSON.parse(shown.stdout) as { values: Record<string, unknown> }).values
    expect(values).toMatchObject({
      auth: { value: "clientCredentials", source: "profile" },
      tokenEndpoint: { value: "https://login.example.com/oauth/token", source: "profile" },
      clientId: { value: "pulse-reader", source: "env" },
      clientSecret: { value: "***", source: "env" },
      audience: { value: "zeebe-api", source: "profile" },
      scopes: { value: [], source: "default" },
    })
    const revealed = await cli(["config", "show", "--profile", "c8", "--show-secrets"], runtime)
    expect(revealed.stdout).toContain("reader-secret")
  })

  it("refuses an Authorization header beside its client credentials", async () => {
    const result = await cli(["config", "set", "c8", "--header", "Authorization: Bearer abc"])
    expect(result.code).toBe(3)
    expect(errorOf(result.stderr)).toMatchObject({
      code: "CONFIG",
      message: 'Profile "c8" would have both client credentials and an Authorization header',
      hint: "Keep one: client credentials options replace a stored Authorization header (`pulse config set c8 --auth clientCredentials`); --auth none switches client credentials off and keeps the header (`pulse config set c8 --auth none -H 'Authorization: ...'`).",
    })
    expect(result.file).toBe(TEXT)
  })

  it("replaces a stored Authorization header with client credentials, and says so", async () => {
    const result = await cli([
      "config",
      "set",
      "headed",
      "--auth",
      "clientCredentials",
      "--oauth-token-endpoint",
      "https://login.example.com/oauth/token",
      "--oauth-client-id",
      "pulse-reader",
      "--oauth-client-secret-env",
      "C8_SECRET",
    ])
    expect(result.code).toBe(0)
    expect(result.stderr).toContain(
      "Notice: removed the Authorization header of the profile; client credentials replace it.",
    )
    expect(JSON.parse(result.file ?? "{}").profiles.headed).toEqual({
      url: C8_URL,
      flavor: "camunda8",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: "https://login.example.com/oauth/token",
        clientId: "pulse-reader",
        clientSecretEnv: "C8_SECRET",
      },
    })
  })

  it("removes its whole auth object with unset auth", async () => {
    const result = await cli(["config", "unset", "c8", "auth"])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.file ?? "{}")).toMatchObject({
      profiles: { c8: { url: C8_URL, flavor: "camunda8" } },
    })
  })

  it("stores a person's login, which its flavor takes, and names the login to run", async () => {
    const result = await cli([
      "config",
      "set",
      "open",
      "--oauth-issuer",
      ISSUER,
      "--oauth-client-id",
      "pulse-cli",
      "--oauth-audience",
      "orchestration-api",
    ])
    expect([result.code, result.stderr]).toEqual([
      0,
      "Next: run `pulse auth login --profile open` in a terminal to log in.\n",
    ])
    expect(JSON.parse(result.file ?? "{}").profiles.open).toEqual({
      url: C8_URL,
      flavor: "camunda8",
      auth: { type: "oauth", issuer: ISSUER, clientId: "pulse-cli", audience: "orchestration-api" },
    })
  })

  it("sends a person to pulse auth login for a login the file holds, which a command uses", async () => {
    const runtime = fakeRuntime({ files: { [CONFIG_PATH]: TEXT } })
    const set = await cli(["config", "set", "login", "--oauth-client-id", "pulse-cli"], runtime)
    expect([set.code, set.stderr]).toEqual([
      0,
      "Next: run `pulse auth login --profile login` in a terminal to log in.\n",
    ])
    const shown = await cli(["config", "show", "--profile", "login", "-o", "json"], runtime)
    expect(shown.code).toBe(0)
    expect((JSON.parse(shown.stdout) as { values: object }).values).toMatchObject({
      auth: { value: "oauth", source: "profile" },
      clientId: { value: "pulse-cli", source: "profile" },
    })
  })

  it("gives it no passthrough, which its flavor does not take, also by turning the flavor", async () => {
    const result = await cli(["config", "set", "gateway", "--flavor", "camunda8"])
    expect(result.code).toBe(3)
    expect(errorOf(result.stderr)).toMatchObject({
      code: "CONFIG",
      message:
        'Profile "gateway" would sign in with passthrough, which its flavor camunda8 does not take',
      hint: "On flavor camunda8 pulse signs in with none, basic, oauth, bearer, clientCredentials: choose one of them with --auth, or remove all auth settings with `pulse config unset gateway auth` first.",
    })
    expect(result.file).toBe(TEXT)
  })
})

describe("the MCP server's passthrough in the user's config file", () => {
  it("leads by the way out of its refusal to a profile the CLI uses", async () => {
    const runtime = fakeRuntime({ files: { [CONFIG_PATH]: TEXT } })
    const refused = await cli(["config", "show", "--profile", "gateway"], runtime)
    expect(refused.code).toBe(3)
    const hint = String(errorOf(refused.stderr).hint)
    const command = /`pulse (config set gateway --auth) <type>`/.exec(hint)?.[1]
    expect(command).toBe("config set gateway --auth")
    const repaired = await cli([...(command ?? "").split(" "), "none"], runtime)
    expect(repaired.code).toBe(0)
    const shown = await cli(["config", "show", "--profile", "gateway"], runtime)
    expect(shown.code).toBe(0)
    expect(JSON.parse(repaired.file ?? "{}")).toMatchObject({
      profiles: { gateway: { auth: { type: "none" } } },
    })
  })
})
