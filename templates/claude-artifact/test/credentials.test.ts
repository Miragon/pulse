import { describe, expect, it } from "vitest"
import {
  clearTextCredentialRefusal,
  credentialsOf,
  isLoopbackHost,
} from "../scripts/credentials.ts"
import { connectPulse, PulseRefusal } from "../scripts/pulse-client.ts"
import { PAGE_TOOLS } from "../src/page.config.ts"
import { startFakeMcpServer } from "./fake-mcp-server.ts"

/**
 * The recorder's credentials (scripts/credentials.ts), which `pnpm record` and the live `pnpm dev`
 * send through the recorder's client (scripts/pulse-client.ts): MCP_TOKEN as a bearer token and
 * each MCP_HEADER_<NAME> as a header of its own, over https or to a loopback host only, and no
 * credential's value in a line the client passes on. Against a fake server on loopback.
 */

const TOKEN = "eyJhbGciOiJSUzI1NiJ9.secret"
const API_KEY = "ak_live_7Hq2v9Lw"

describe("the recorder's credentials", () => {
  const refusal = (url: string, variables: readonly string[]) =>
    clearTextCredentialRefusal(new URL(url), variables)

  it("refuses plain http beyond loopback for MCP_TOKEN and a header, naming the host and the variables", () => {
    const text = refusal("http://pulse.internal:8400/mcp", ["MCP_TOKEN"])
    expect(text).toContain("pulse.internal:8400")
    expect(text).toMatch(/^MCP_TOKEN is set, .* its value would cross the network unencrypted/)
    expect(refusal("http://10.0.0.7/mcp", ["MCP_HEADER_X_API_KEY"])).toContain("10.0.0.7")
    expect(refusal("http://localhost.example.com/mcp", ["MCP_TOKEN"])).not.toBeNull()
    expect(refusal("http://127.8.9.10/mcp", ["MCP_TOKEN"])).toContain("127.8.9.10")
    expect(refusal("http://pulse.localhost/mcp", ["MCP_TOKEN"])).toContain("pulse.localhost")
    const three = ["MCP_TOKEN", "MCP_HEADER_X_API_KEY", "MCP_HEADER_X_TENANT"]
    expect(refusal("http://crm.internal/mcp", three)).toMatch(
      /^MCP_TOKEN, MCP_HEADER_X_API_KEY and MCP_HEADER_X_TENANT are set, .* their values would/,
    )
  })

  it("sends them over https, to a loopback host, and refuses nothing without one", () => {
    expect(refusal("https://pulse.example.com/mcp", ["MCP_TOKEN"])).toBeNull()
    for (const url of [
      "http://localhost:8400/mcp",
      "http://LOCALHOST:8400/mcp",
      "http://127.0.0.1:8400/mcp",
      "http://[::1]:8400/mcp",
    ]) {
      expect(refusal(url, ["MCP_TOKEN", "MCP_HEADER_X_API_KEY"]), url).toBeNull()
    }
    expect(refusal("http://pulse.internal/mcp", [])).toBeNull()
  })

  it("counts localhost, 127.0.0.1 and [::1] as loopback, nothing else", () => {
    expect(["localhost", "[::1]", "127.0.0.1"].every(isLoopbackHost)).toBe(true)
    expect(
      ["0.0.0.0", "127.255.0.1", "127.0.0.1.example.com", "::1", "a.localhost"].some(
        isLoopbackHost,
      ),
    ).toBe(false)
  })

  it("sends MCP_TOKEN as a bearer token and each MCP_HEADER_<NAME> as its header, an empty one as none", () => {
    const credentials = credentialsOf({
      MCP_TOKEN: TOKEN,
      MCP_HEADER_X_API_KEY: ` ${API_KEY} `,
      MCP_HEADER_x_tenant: "acme",
      MCP_HEADER_EMPTY: "",
      MCP_URL: "https://crm.example.com/mcp",
    })
    expect(credentials.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      "x-api-key": API_KEY,
      "x-tenant": "acme",
    })
    expect(credentials.variables).toEqual([
      "MCP_TOKEN",
      "MCP_HEADER_X_API_KEY",
      "MCP_HEADER_x_tenant",
    ])
    expect(credentials.refusals).toEqual([])
    expect(credentialsOf({ MCP_TOKEN: "" }).headers).toEqual({})
  })

  it("refuses a name no header has, a value no header carries and two variables of one header, never naming a value", () => {
    const { refusals } = credentialsOf({
      MCP_TOKEN: TOKEN,
      MCP_HEADER_AUTHORIZATION: `Basic ${API_KEY}`,
      MCP_HEADER_X__KEY: API_KEY,
      MCP_HEADER_X_LINE: `${API_KEY}\nX-Injected: 1`,
    })
    expect(refusals).toEqual([
      "MCP_HEADER_X__KEY names no header: write its name in letters and digits, an underscore " +
        "for each hyphen (MCP_HEADER_X_API_KEY sends x-api-key).",
      "MCP_TOKEN and MCP_HEADER_AUTHORIZATION both set the authorization header: set one of them.",
      "MCP_HEADER_X_LINE holds a character a header cannot carry (a line break, say, or a letter " +
        "beyond ASCII): set it as the server issued it.",
    ])
    expect(refusals.join("\n")).not.toContain(API_KEY)
  })
})

describe("the recorder's client and its credentials", () => {
  const answer = () => ({ answered: true })

  it("sends the bearer token and each header to the server", async () => {
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, answer })
    const env = { MCP_URL: fake.url, MCP_TOKEN: TOKEN, MCP_HEADER_X_API_KEY: API_KEY }
    const client = await connectPulse(env)
    try {
      await client.callTool(PAGE_TOOLS[0], {})
      expect(fake.calls[0]?.headers).toMatchObject({
        authorization: `Bearer ${TOKEN}`,
        "x-api-key": API_KEY,
      })
    } finally {
      await client.close()
      await fake.close()
    }
  })

  it("refuses before it connects: a header over plain http beyond loopback, a name no header has", async () => {
    const remote = { MCP_URL: "http://crm.internal/mcp", MCP_HEADER_X_API_KEY: API_KEY }
    await expect(connectPulse(remote)).rejects.toBeInstanceOf(PulseRefusal)
    await expect(connectPulse(remote)).rejects.toMatchObject({
      lines: [expect.stringMatching(/^MCP_HEADER_X_API_KEY is set, but MCP_URL is plain http/)],
    })
    const misnamed = { MCP_URL: "https://crm.example.com/mcp", MCP_HEADER_X__KEY: API_KEY }
    await expect(connectPulse(misnamed)).rejects.toMatchObject({
      lines: [expect.stringMatching(/^MCP_HEADER_X__KEY names no header/)],
    })
  })

  it("passes on a server's error page without the credentials it shows", async () => {
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, answer, refuseWith: 500 })
    const env = { MCP_URL: fake.url, MCP_TOKEN: TOKEN, MCP_HEADER_X_API_KEY: API_KEY }
    try {
      const error = await connectPulse(env).then(
        () => expect.fail("the server refuses every request"),
        (thrown: unknown) => thrown as Error,
      )
      expect(error.message).toContain('"x-api-key":"[MCP_HEADER_X_API_KEY]"')
      expect(error.message).toContain("Bearer [MCP_TOKEN]")
      expect(error.message).not.toContain(API_KEY)
      expect(error.message).not.toContain(TOKEN)
    } finally {
      await fake.close()
    }
  })
})
