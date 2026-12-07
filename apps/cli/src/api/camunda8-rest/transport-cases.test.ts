/**
 * TRANSPORT_CASES of @miragon/pulse-http through the CLI's wiring of a cluster's transport: the
 * configuration resolved from the CLI's variables for the flavor camunda8 (PULSE_CLI_URL,
 * PULSE_CLI_TIMEOUT, the auth), the auth provider and the client a command gets, and the read the
 * case names sent through c8-core's transport port as c8-core sends it (a GET of its path, a
 * search's POST with its body, a path value encoded as c8-core encodes a key), against the
 * package's loopback engine of each case. Every request of a cluster reads, so a case of a write
 * is none the cluster's transport can express. A renewing credential is the client credentials
 * grant (PULSE_CLI_AUTH=clientCredentials) against a token endpoint of the test's own, which
 * issues the case's tokens in turn while the clock moves past a young token's age with each
 * request to the cluster. What a person or an agent would read (the error's message, hint and the
 * cluster's message, or the answer) is the observation's text.
 */

import {
  type CaseCapability,
  caseFindings,
  casesFor,
  type Observed,
  TRANSPORT_CASES,
  type TransportCase,
} from "@miragon/pulse-http/testing"
import { startCaseEngine } from "@miragon/pulse-http/testing/loopback"
import { describe, expect, it } from "vitest"
import { urlOf } from "../../../test/support/client-credentials.js"
import { fakeRuntime } from "../../../test/support/fake-runtime.js"
import { authDeps } from "../../../test/support/oauth.js"
import { createAuthProvider } from "../../auth/index.js"
import { isSecretHeader } from "../../config/headers.js"
import { resolveConfig } from "../../config/resolve.js"
import { PulseCliError } from "../../errors.js"
import { createClient } from "../../http/client.js"
import { stringifyJson } from "../../util.js"
import { clusterTransport, failureOf } from "./transport.js"

/** What the CLI can express on a cluster: Basic, a fixed bearer token, client credentials. */
const CLI: readonly CaseCapability[] = ["basic", "bearer", "renewal"]

/** What the CLI decides otherwise, on purpose, beyond its capabilities. */
const DECIDED_OTHERWISE: Readonly<Record<string, string>> = {
  "too-large-response": "the CLI caps no answer (transport plan 2.4)",
  "too-large-announced": "the CLI caps no answer (transport plan 2.4)",
  "at-the-size-cap": "the CLI caps no answer, and the case answers text where a cluster reads JSON",
}

/** The token endpoint of the client credentials of a renewing case, on loopback. */
const TOKEN_ENDPOINT = "http://127.0.0.1:9/token"

/** Past the age of a young token, whose refusal earns no renewal (`EXPIRY.youngTokenMs`). */
const PAST_A_YOUNG_TOKEN_MS = 31_000

const CLIENT = {
  PULSE_CLI_AUTH: "clientCredentials",
  PULSE_CLI_OAUTH_TOKEN_ENDPOINT: TOKEN_ENDPOINT,
  PULSE_CLI_OAUTH_CLIENT_ID: "pulse-case",
  PULSE_CLI_OAUTH_CLIENT_SECRET: "case-secret",
}

/** The CLI's variables for a case's connection, as a user would set them for a cluster. */
function envOf(kase: TransportCase, origin: string): Record<string, string> {
  const { root, timeoutMs, credential } = kase.connection
  const base = {
    PULSE_CLI_FLAVOR: "camunda8",
    PULSE_CLI_URL: `${origin}${root}`,
    PULSE_CLI_TIMEOUT: String(timeoutMs),
  }
  if (credential.type === "basic") {
    return {
      ...base,
      PULSE_CLI_USERNAME: credential.username,
      PULSE_CLI_PASSWORD: credential.password,
    }
  }
  if (credential.type === "renewable") return { ...base, ...CLIENT }
  return credential.type === "bearer"
    ? { ...base, PULSE_CLI_AUTH: "bearer", PULSE_CLI_TOKEN: credential.token }
    : base
}

/**
 * The real `fetch` to the case's engine and a clock past a young token's age with each request
 * to it; the case's tokens from the token endpoint, one per request.
 */
function machineOf(kase: TransportCase) {
  const { credential } = kase.connection
  const tokens = credential.type === "renewable" ? [...credential.tokens] : []
  let now = 1_000_000
  const caseFetch: typeof fetch = (input, init) => {
    if (urlOf(input) === TOKEN_ENDPOINT) {
      return Promise.resolve(
        Response.json({ access_token: tokens.shift(), token_type: "Bearer", expires_in: 3600 }),
      )
    }
    now += PAST_A_YOUNG_TOKEN_MS
    return fetch(input, init)
  }
  return { fetch: caseFetch, now: () => now }
}

/** A failure as the case reads it, by the fields the transport copies for c8-core. */
function failed(error: unknown): Observed {
  if (!(error instanceof PulseCliError)) throw error
  const { message, details } = error
  const text = [message, details.hint, details.engineMessage].join("\n")
  const fields = failureOf(error)
  if (fields?.kind === "answered") {
    const outcome = fields.redirect ? "redirect" : fields.status === 401 ? "unauthorized" : "status"
    return { outcome, status: fields.status, mayHaveApplied: false, text }
  }
  if (fields?.kind === "transport") return { outcome: fields.reason, mayHaveApplied: false, text }
  // The configuration refuses a token with a line break inside.
  return { outcome: "credential", mayHaveApplied: false, text }
}

/** The read of `kase` as c8-core sends it: its path values encoded as a key. */
function pathOf(kase: TransportCase): string {
  const { path, values = {} } = kase.request
  return path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(values[name] ?? ""))
}

async function observe(kase: TransportCase, origin: string): Promise<Observed> {
  try {
    const config = resolveConfig({}, envOf(kase, origin), undefined)
    const machine = machineOf(kase)
    const auth = createAuthProvider(config.auth, authDeps(fakeRuntime(machine)))
    const { url, timeoutMs, headers } = config
    const client = createClient({ url, auth, timeoutMs, headers, isSecretHeader, ...machine })
    const transport = clusterTransport({ baseUrl: url, headers }, client)
    const { method, body } = kase.request
    const value =
      method === "POST"
        ? await transport.post(pathOf(kase), JSON.parse(body ?? "{}"))
        : await transport.get(pathOf(kase))
    return { outcome: "answered", status: 200, text: stringifyJson(value) ?? "" }
  } catch (error) {
    return failed(error)
  }
}

describe("the CLI's wiring of a cluster's transport", () => {
  const expressed = casesFor(CLI).filter(
    (kase) => kase.request.intent === "read" && !Object.hasOwn(DECIDED_OTHERWISE, kase.name),
  )

  it("names the cases it leaves out: writes, passthrough, read-only, a caller's abort, a cap", () => {
    const left = TRANSPORT_CASES.filter((kase) => !expressed.includes(kase))
    expect(left.filter((kase) => kase.request.intent === "read").map((kase) => kase.name)).toEqual([
      "cancelled-by-the-caller",
      "too-large-response",
      "too-large-announced",
      "at-the-size-cap",
      "unauthorized-passthrough",
      "read-only-sends-a-reading-post",
    ])
  })

  it.each(expressed.map((kase) => [kase.name, kase] as const))("passes %s", async (_name, kase) => {
    const engine = await startCaseEngine(kase)
    try {
      const observed = await observe(kase, engine.origin)
      expect(caseFindings(kase, observed, engine.seen)).toEqual([])
    } finally {
      await engine.close()
    }
  })
})
