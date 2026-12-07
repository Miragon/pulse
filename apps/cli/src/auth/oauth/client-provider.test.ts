/**
 * The client credentials grant of a cluster across the runs of one machine (client-store.ts,
 * client-provider.ts): runs share one token through a file of mode 0600 under the lock, renew it
 * by the shared policy, read a file of another shape as empty, and a failed token request holds
 * every run until its hold ends, a day at most.
 */

import { describe, expect, it } from "vitest"
import {
  CLIENT_CONFIG,
  clientFiles,
  clientMachine,
  refusal,
  tokenReply,
} from "../../../test/support/client-credentials.js"
import { TOKEN_DIR } from "../../../test/support/oauth.js"
import { PulseCliError } from "../../errors.js"

describe("the token of a client across runs", () => {
  it("is asked once by runs that start together, and every run sends it", async () => {
    const machine = clientMachine([tokenReply("tok-1"), tokenReply("tok-2")])
    const tokens = await Promise.all(Array.from({ length: 8 }, () => machine.run()))
    expect(tokens).toEqual(Array(8).fill("tok-1"))
    expect(machine.forms).toHaveLength(1)
  })

  it("asks with the client's id and secret in the form, as the MCP server asks", async () => {
    const machine = clientMachine([tokenReply("tok-1")])
    await machine.run({ ...CLIENT_CONFIG, scopes: ["read", "write"] })
    expect(Object.fromEntries(machine.forms[0]!)).toEqual({
      grant_type: "client_credentials",
      audience: "zeebe-api",
      scope: "read write",
      client_id: "pulse-reader",
      client_secret: "reader-secret",
    })
  })

  it("keeps it in a file of mode 0600 in a directory of 0700, written under the lock", async () => {
    const machine = clientMachine([tokenReply("tok-1")])
    await machine.run()
    const [file] = clientFiles(machine.runtime)
    expect(file).toMatch(new RegExp(`^${TOKEN_DIR}/client-[0-9a-f]{32}\\.json$`))
    expect(machine.runtime.files.get(file!)?.mode).toBe(0o600)
    expect(machine.runtime.dirModes.get(TOKEN_DIR)).toBe(0o700)
    expect(machine.runtime.locks.map(({ path }) => path)).toContain(`${file!}.lock`)
  })

  it("keeps a file per client, its secret and audience part of the key, the scopes in any order", async () => {
    const machine = clientMachine([tokenReply("tok-1"), tokenReply("tok-2"), tokenReply("tok-3")])
    await machine.run({ ...CLIENT_CONFIG, scopes: ["a", "b"] })
    expect(await machine.run({ ...CLIENT_CONFIG, scopes: ["b", "a"] })).toBe("tok-1")
    expect(await machine.run({ ...CLIENT_CONFIG, clientSecret: "rotated" })).toBe("tok-2")
    expect(await machine.run({ ...CLIENT_CONFIG, audience: "other" })).toBe("tok-3")
    expect(clientFiles(machine.runtime)).toHaveLength(3)
  })

  it("renews it by the shared policy: from 30 s before a token of 300 s expires", async () => {
    const machine = clientMachine([tokenReply("tok-1"), tokenReply("tok-2")])
    await machine.run()
    machine.advance(269_000)
    expect(await machine.run()).toBe("tok-1")
    machine.advance(1_000)
    expect(await machine.run()).toBe("tok-2")
    expect(machine.forms).toHaveLength(2)
  })

  it("counts a token whose answer names no lifetime as one of 300 s", async () => {
    const machine = clientMachine([tokenReply("tok-1", null), tokenReply("tok-2")])
    await machine.run()
    machine.advance(269_000)
    expect(await machine.run()).toBe("tok-1")
    machine.advance(1_000)
    expect(await machine.run()).toBe("tok-2")
  })

  it("reads a file of another shape as empty and replaces it", async () => {
    const machine = clientMachine([tokenReply("tok-1"), tokenReply("tok-2")])
    await machine.run()
    const [file] = clientFiles(machine.runtime)
    for (const text of ["{not json", '{"version":2}', '{"version":1,"token":{"accessToken":1}}']) {
      machine.runtime.files.set(file!, { data: new TextEncoder().encode(text), mode: 0o600 })
      expect(await machine.run()).toBe("tok-2")
    }
    expect(machine.forms).toHaveLength(4)
  })

  it("fails with CONFIG on a file it cannot read, naming it", async () => {
    const machine = clientMachine([tokenReply("tok-1")])
    await machine.run()
    const [file] = clientFiles(machine.runtime)
    machine.runtime.files.delete(file!)
    machine.runtime.dirs.add(file!)
    const error = await machine.run()
    expect(error).toMatchObject({ code: "CONFIG" })
    expect((error as Error).message).toMatch(new RegExp(`^Cannot read the token file ${file!} `))
  })
})

describe("a token request that failed holds every run", () => {
  it("until a minute after a refusal: nothing is sent at 59 s, the endpoint is asked at 61 s", async () => {
    const machine = clientMachine([refusal(401, "unauthorized_client"), tokenReply("tok-1")])
    const first = await machine.run()
    expect(first).toBeInstanceOf(PulseCliError)
    expect(first).toMatchObject({ code: "UNAUTHORIZED", exitCode: 4 })
    machine.advance(59_000)
    const held = (await machine.run()) as PulseCliError
    expect(held.code).toBe("UNAUTHORIZED")
    expect(held.message).toBe(
      "The token endpoint refused client pulse-reader (unauthorized_client: unauthorized_client said), held since 2023-11-14T22:13:20.000Z: nothing was sent",
    )
    expect(held.details.hint).toContain(
      "pulse asks the token endpoint again from 2023-11-14T22:14:20.000Z, in every run of this client; `pulse auth logout` ends the wait now.",
    )
    expect(machine.forms).toHaveLength(1)
    machine.advance(2_000)
    expect(await machine.run()).toBe("tok-1")
    expect(machine.forms).toHaveLength(2)
  })

  it("for the Retry-After of a rate limit, and keeps a stored token that has not expired", async () => {
    const limited = refusal(429, undefined, { "Retry-After": "30" })
    const machine = clientMachine([tokenReply("tok-1"), limited, tokenReply("tok-2")])
    await machine.run()
    machine.advance(280_000)
    expect(await machine.run()).toBe("tok-1")
    expect(machine.forms).toHaveLength(2)
    machine.advance(19_000)
    expect(await machine.run()).toBe("tok-1")
    machine.advance(6_000)
    expect(await machine.run()).toMatchObject({ code: "RETRY_LATER", exitCode: 8 })
    expect(machine.forms).toHaveLength(2)
    machine.advance(6_000)
    expect(await machine.run()).toBe("tok-2")
  })

  it("for a day at most, whatever a Retry-After asks", async () => {
    const limited = refusal(429, undefined, { "Retry-After": "99999999999999" })
    const machine = clientMachine([limited, tokenReply("tok-1")])
    const first = (await machine.run()) as PulseCliError
    expect(first).toMatchObject({ code: "RETRY_LATER", exitCode: 8 })
    expect(first.details.hint).toContain("again from 2023-11-15T22:13:20.000Z")
    machine.advance(86_399_000)
    expect(await machine.run()).toMatchObject({ code: "RETRY_LATER", exitCode: 8 })
    machine.advance(1_000)
    expect(await machine.run()).toBe("tok-1")
    expect(machine.forms).toHaveLength(2)
  })

  it("fails a run held by a refusal although its stored token has not expired", async () => {
    const machine = clientMachine([tokenReply("tok-1"), refusal(401, "invalid_client")])
    await machine.run()
    machine.advance(280_000)
    expect(await machine.run()).toMatchObject({ code: "UNAUTHORIZED" })
    expect(await machine.run()).toMatchObject({ code: "UNAUTHORIZED" })
    expect(machine.forms).toHaveLength(2)
  })

  it("ends for another configuration, which keeps a file of its own", async () => {
    const machine = clientMachine([refusal(401, "invalid_client"), tokenReply("tok-1")])
    await machine.run()
    expect(await machine.run({ ...CLIENT_CONFIG, clientSecret: "corrected" })).toBe("tok-1")
  })
})
