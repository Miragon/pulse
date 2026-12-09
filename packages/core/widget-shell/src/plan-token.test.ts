import { randomBytes } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
  canonicalJson,
  createPlanSigner,
  type PlanBinding,
  type PlanRefusal,
  planSignerFromEnv,
  PlanTokenError,
} from "./plan-token.js"

/**
 * The token of a write's plan (W7 (c) of #842): signed with HMAC-SHA256, it holds five minutes and
 * confirms exactly the tool, arguments, engine and caller it was signed for; every other token is
 * refused with a code of its own.
 */

const NOW = Date.UTC(2026, 11, 9, 10, 0, 0)
const KEY = new Uint8Array(randomBytes(32))
const OTHER_KEY = new Uint8Array(randomBytes(32))

const BINDING: PlanBinding = {
  tool: "engine_delete_process_instance",
  arguments: { processInstanceId: "pi-1", skipSubprocesses: false },
  engine: "prod-a",
  caller: "alice",
}

/** The refusal's code when `verify` throws, else undefined. */
function refusalOf(verify: () => void): PlanRefusal | undefined {
  try {
    verify()
    return undefined
  } catch (error) {
    if (error instanceof PlanTokenError) return error.code
    throw error
  }
}

const signer = createPlanSigner([KEY])
const { token, expiresAt } = signer.sign(BINDING, NOW)
const refused = (candidate: string, binding: PlanBinding = BINDING, now = NOW + 1000) =>
  refusalOf(() => signer.verify(candidate, binding, now))

/** `token` with its payload's member `name` set to `value`, its signature as it was. */
function altered(name: string, value: unknown): string {
  const [version, body, mac] = token.split(".")
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as object
  const changed = Buffer.from(JSON.stringify({ ...payload, [name]: value })).toString("base64url")
  return [version, changed, mac].join(".")
}

describe("a plan's token", () => {
  it("confirms the plan it was signed for, for five minutes", () => {
    expect(expiresAt).toBe(NOW + 5 * 60 * 1000)
    expect(refused(token)).toBeUndefined()
    expect(refused(token, BINDING, expiresAt - 1)).toBeUndefined()
  })

  it("binds the arguments by their canonical JSON: neither member order nor an undefined member counts", () => {
    const reordered = { skipSubprocesses: false, processInstanceId: "pi-1", reason: undefined }
    expect(refused(token, { ...BINDING, arguments: reordered })).toBeUndefined()
    expect(canonicalJson({ b: [1, { d: undefined, c: 2 }], a: null })).toBe(
      '{"a":null,"b":[1,{"c":2}]}',
    )
    expect(canonicalJson([undefined])).toBe("[null]")
  })

  it("is refused once expired: PLAN_TOKEN_EXPIRED, naming when", () => {
    expect(refused(token, BINDING, expiresAt)).toBe("PLAN_TOKEN_EXPIRED")
    expect(() => signer.verify(token, BINDING, expiresAt)).toThrow(
      "planToken expired at 2026-12-09T10:05:00.000Z: a plan holds 5 minutes. Call again without planToken for a new plan.",
    )
  })

  it("is refused for another plan: other arguments, or another tool (PLAN_TOKEN_OTHER_PLAN)", () => {
    const otherArgs = { ...BINDING, arguments: { ...BINDING.arguments, skipSubprocesses: true } }
    expect(refused(token, otherArgs)).toBe("PLAN_TOKEN_OTHER_PLAN")
    expect(refused(token, { ...BINDING, arguments: { processInstanceId: "pi-2" } })).toBe(
      "PLAN_TOKEN_OTHER_PLAN",
    )
    expect(() => signer.verify(token, { ...BINDING, tool: "engine_throw_signal" }, NOW)).toThrow(
      /^planToken confirms a plan of engine_delete_process_instance: it runs only the plan it came with/,
    )
  })

  it("is refused on another engine: PLAN_TOKEN_OTHER_ENGINE, naming both", () => {
    expect(() => signer.verify(token, { ...BINDING, engine: "prod-b" }, NOW)).toThrow(
      'planToken confirms a plan for engine "prod-a", and this call goes to "prod-b".',
    )
    expect(refused(token, { ...BINDING, engine: undefined })).toBe("PLAN_TOKEN_OTHER_ENGINE")
  })

  it("is refused for another caller, and carries no caller's id: PLAN_TOKEN_OTHER_CALLER", () => {
    expect(refused(token, { ...BINDING, caller: "bob" })).toBe("PLAN_TOKEN_OTHER_CALLER")
    expect(refused(token, { ...BINDING, caller: undefined })).toBe("PLAN_TOKEN_OTHER_CALLER")
    const [, body] = token.split(".")
    expect(Buffer.from(body, "base64url").toString("utf8")).not.toContain("alice")
  })

  it("is refused when altered or signed with a key this server does not hold: PLAN_TOKEN_FORGED", () => {
    // A forger who rewrites the engine, the expiry or the arguments' hash keeps the old signature.
    expect(refused(altered("e", "prod-b"), { ...BINDING, engine: "prod-b" })).toBe(
      "PLAN_TOKEN_FORGED",
    )
    expect(refused(altered("x", NOW / 1000 + 3600), BINDING, expiresAt + 1)).toBe(
      "PLAN_TOKEN_FORGED",
    )
    const flipped = `${token.slice(0, -5)}${token.at(-5) === "A" ? "B" : "A"}${token.slice(-4)}`
    expect(refused(flipped)).toBe("PLAN_TOKEN_FORGED")
    expect(refused(`${token.split(".").slice(0, 2).join(".")}.`)).toBe("PLAN_TOKEN_FORGED")
    // Another replica's own key, or a restart without MCP_PLAN_KEYS.
    expect(refused(createPlanSigner([OTHER_KEY]).sign(BINDING, NOW).token)).toBe(
      "PLAN_TOKEN_FORGED",
    )
    expect(refused(createPlanSigner().sign(BINDING, NOW).token)).toBe("PLAN_TOKEN_FORGED")
    expect(() => signer.verify(altered("k", "unknown-kid"), BINDING, NOW)).toThrow(
      /^planToken does not carry this server's signature: it was altered, or signed with a key this server does not hold \(another replica without the same MCP_PLAN_KEYS/,
    )
  })

  it.each([
    ["no token at all", "not-a-token"],
    ["another version", token.replace(/^v1\./, "v2.")],
    ["a part too many", `${token}.x`],
    ["a payload that is no JSON", `v1.${Buffer.from("{").toString("base64url")}.AAAA`],
    ["a payload without its members", altered("t", 7)],
    ["an expiry that is no whole number", altered("x", 1.5)],
  ])("is refused when malformed (%s): PLAN_TOKEN_MALFORMED", (_case, candidate) => {
    expect(refused(candidate)).toBe("PLAN_TOKEN_MALFORMED")
  })

  it("says so in words of its own, leading with nothing but the refusal", () => {
    expect(() => signer.verify("x", BINDING, NOW)).toThrow(
      "planToken is no plan token of this server. Call again without planToken for a new plan.",
    )
  })
})

describe("the signing keys", () => {
  it("signs with the first and verifies with every one, so a key rotates without refusing a plan", () => {
    const before = createPlanSigner([OTHER_KEY]).sign(BINDING, NOW).token
    const rotated = createPlanSigner([KEY, OTHER_KEY])
    expect(refusalOf(() => rotated.verify(before, BINDING, NOW))).toBeUndefined()
    const after = rotated.sign(BINDING, NOW).token
    expect(refusalOf(() => signer.verify(after, BINDING, NOW))).toBeUndefined()
    expect(refusalOf(() => createPlanSigner([OTHER_KEY]).verify(after, BINDING, NOW))).toBe(
      "PLAN_TOKEN_FORGED",
    )
  })

  it("come from MCP_PLAN_KEYS, so every replica that holds them verifies the others' plans", () => {
    const keys = `${Buffer.from(KEY).toString("base64url")}, ${Buffer.from(OTHER_KEY).toString("base64url")}`
    const replica = planSignerFromEnv({ MCP_PLAN_KEYS: keys })
    expect(replica.ephemeral).toBe(false)
    expect(refusalOf(() => replica.verify(token, BINDING, NOW))).toBeUndefined()
  })

  it("are this process's own without MCP_PLAN_KEYS (ephemeral), its plans refused elsewhere", () => {
    for (const env of [{}, { MCP_PLAN_KEYS: "  " }]) {
      const alone = planSignerFromEnv(env)
      expect(alone.ephemeral).toBe(true)
      const own = alone.sign(BINDING, NOW).token
      expect(refusalOf(() => alone.verify(own, BINDING, NOW))).toBeUndefined()
      expect(refusalOf(() => planSignerFromEnv(env).verify(own, BINDING, NOW))).toBe(
        "PLAN_TOKEN_FORGED",
      )
    }
  })

  it("fail the boot when one cannot be a key, named by its position, never by its value", () => {
    const short = Buffer.from(randomBytes(31)).toString("base64url")
    const good = Buffer.from(KEY).toString("base64url")
    expect(() => planSignerFromEnv({ MCP_PLAN_KEYS: `${good},${short}` })).toThrow(
      /^MCP_PLAN_KEYS: key 2 holds 31 bytes, fewer than 32\. Set one or more keys of at least 32 random bytes in base64url/,
    )
    expect(() => planSignerFromEnv({ MCP_PLAN_KEYS: "a+b/c" })).toThrow(
      /^MCP_PLAN_KEYS: key 1 is not base64url/,
    )
    expect(() => planSignerFromEnv({ MCP_PLAN_KEYS: " , " })).toThrow(/^MCP_PLAN_KEYS holds no key/)
    try {
      planSignerFromEnv({ MCP_PLAN_KEYS: `${good},${short}` })
    } catch (error) {
      expect(String(error)).not.toContain(short)
    }
  })
})
