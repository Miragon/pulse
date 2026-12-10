import { randomBytes } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import type { ComposableModule } from "./composition.js"
import {
  createComposedServer,
  type ComposedServerOptions,
  type RunningServer,
} from "./composed-server.js"
import { OVER_SOCKETS, rpc } from "./composed-server.test-support.js"
import { createPlanSigner } from "./plan-token.js"
import { createToolRegistrar } from "./tool-registrar.js"

/**
 * The boot's signer of write plans (W7 (c) of #842): it reads `MCP_PLAN_KEYS` before any I/O, signs
 * with it the plans of every registrar its modules build, however a module built it (the starter's
 * `createToolRegistrar(server, store)` names no signer), and warns where a tool that plans is
 * registered and its key is this process's own. Every request builds a server of its own, so a
 * plan one request made is confirmed by the next with nothing held between them.
 */

const KEY = Buffer.from(randomBytes(32)).toString("base64url")
const running: RunningServer[] = []
let sent: string[] = []

beforeEach(() => {
  sent = []
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.shutdown()))
  vi.restoreAllMocks()
})

/** A module whose registrar names no signer, as the starter's: one destructive write, or a read. */
const crm = (destructive: boolean): ComposableModule<object> => ({
  name: "crm",
  configFromEnv: () => ({}),
  knownEnvVars: [],
  createPlugin: () => ({
    name: "crm",
    register: (server) => {
      createToolRegistrar(
        server,
        {},
      )({
        name: "crm_delete_customer",
        description: "Deletes a customer.",
        inputSchema: { customerId: z.string() },
        annotations: destructive ? { destructiveHint: true } : { readOnlyHint: true },
        audit: { targets: ["customerId"] },
        handler: (_client, args) => {
          sent.push(args.customerId)
          return Promise.resolve({ deleted: args.customerId })
        },
      })
    },
  }),
})

function options(env: NodeJS.ProcessEnv, destructive = true): ComposedServerOptions {
  return {
    info: { name: "plans-test", version: "0.0.0" },
    modules: [crm(destructive)],
    bundle: { jsPath: "/nonexistent/mcp-app.js" },
    env,
  }
}

async function boot(env: NodeJS.ProcessEnv) {
  const server = await (
    await createComposedServer(options(env))
  ).listen({
    port: 0,
    host: "127.0.0.1",
  })
  running.push(server)
  return server
}

const keyWarnings = () =>
  vi
    .mocked(console.warn)
    .mock.calls.map(([line]) => String(line))
    .filter((line) => line.includes("MCP_PLAN_KEYS"))

interface CallResult {
  structuredContent?: { planToken?: string; deleted?: string }
  content: { text: string }[]
}

const callDelete = async (port: number, planToken?: string) =>
  (await rpc(port, "tools/call", {
    name: "crm_delete_customer",
    arguments: { customerId: "c-1", ...(planToken === undefined ? {} : { planToken }) },
  })) as unknown as CallResult

describe("the boot's signer of write plans", OVER_SOCKETS, () => {
  it("confirms over two requests what the first planned, with nothing held between them", async () => {
    const server = await boot({ MCP_PLAN_KEYS: KEY })
    const plan = await callDelete(server.port)
    expect(sent).toEqual([])
    const done = await callDelete(server.port, plan.structuredContent?.planToken)
    expect(done.structuredContent).toEqual({ deleted: "c-1" })
    expect(sent).toEqual(["c-1"])
  })

  it("keys the plans of every replica that holds MCP_PLAN_KEYS alike: one confirms another's", async () => {
    const [first, second] = [await boot({ MCP_PLAN_KEYS: KEY }), await boot({ MCP_PLAN_KEYS: KEY })]
    const plan = await callDelete(first.port)
    await callDelete(second.port, plan.structuredContent?.planToken)
    expect(sent).toEqual(["c-1"])
    expect(keyWarnings()).toEqual([])
  })

  it("signs a module's plans with MCP_PLAN_KEYS, as a replica in another process verifies them", async () => {
    const server = await boot({ MCP_PLAN_KEYS: KEY })
    const plan = await callDelete(server.port)
    const replica = createPlanSigner([Buffer.from(KEY, "base64url")])
    const binding = {
      tool: "crm_delete_customer",
      arguments: { customerId: "c-1" },
      engine: undefined,
      caller: undefined,
    }
    expect(() => replica.verify(plan.structuredContent?.planToken ?? "", binding)).not.toThrow()
  })

  it("warns without MCP_PLAN_KEYS where a tool plans: another replica refuses its plans", async () => {
    const [first, second] = [await boot({}), await boot({})]
    expect(keyWarnings()).toEqual([
      expect.stringMatching(
        /^\[plans-test\] MCP_PLAN_KEYS is unset, so the plans of the destructive and bulk writes are signed with a key of this process alone/,
      ),
      expect.stringMatching(/^\[plans-test\] MCP_PLAN_KEYS is unset/),
    ])
    const plan = await callDelete(first.port)
    const refused = await callDelete(second.port, plan.structuredContent?.planToken)
    expect(refused.content[0].text).toMatch(/^\[PLAN_TOKEN_FORGED\] /)
    expect(sent).toEqual([])
  })

  it("warns of nothing where no tool plans, and reads MCP_PLAN_KEYS as the boot's own", async () => {
    await createComposedServer(options({}, false))
    expect(keyWarnings()).toEqual([])
    expect(vi.mocked(console.warn).mock.calls.join("\n")).not.toContain("Unknown environment")
    await createComposedServer(options({ MCP_PLAN_KEYS: KEY }, false))
    expect(vi.mocked(console.warn).mock.calls.join("\n")).not.toContain("MCP_PLAN_KEYS")
  })

  it("fails the boot on a key that cannot be one, before it listens", async () => {
    await expect(createComposedServer(options({ MCP_PLAN_KEYS: "short" }))).rejects.toThrow(
      /^MCP_PLAN_KEYS: key 1 holds 3 bytes, fewer than 32\./,
    )
  })
})
