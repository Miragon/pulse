import { describe, expect, it } from "vitest"
import { fakeFetch, httpClient, json, REQUEST } from "../../test/support/http-client.js"
import { maskHeaders } from "../output/secrets.js"
import { send } from "./client.js"
import type { TraceEvent } from "./types.js"

/** Key headers of the gateways in front of an engine that no name part of the old rule caught. */
const GATEWAY_KEYS = {
  "Ocp-Apim-Subscription-Key": "apim-4711",
  "X-Functions-Key": "func-4711",
  "X-Auth-Key": "cf-4711",
  "X-Session-Id": "sess-4711",
}

describe("the key headers of a gateway", () => {
  it("are masked in what the engine sends back", async () => {
    const { fetch } = fakeFetch(
      json(500, {
        type: "ProcessEngineException",
        message: "refused apim-4711 func-4711 cf-4711 sess-4711 for tenant-7",
      }),
    )
    const headers = { ...GATEWAY_KEYS, "X-Tenant": "tenant-7" }
    const request = { ...REQUEST, headers: { ...REQUEST.headers, ...headers } }

    const response = await send(request, httpClient(fetch, { headers }))

    expect(JSON.parse(new TextDecoder().decode(response.body))).toEqual({
      type: "ProcessEngineException",
      message: "refused *** *** *** *** for tenant-7",
    })
  })

  it("are masked in the trace unless the secrets are shown", async () => {
    const request = { ...REQUEST, headers: { ...REQUEST.headers, ...GATEWAY_KEYS } }
    const traced = async (showSecrets: boolean) => {
      const events: TraceEvent[] = []
      const { fetch } = fakeFetch(json(200))
      const trace = (event: TraceEvent) => events.push(event)
      await send(request, httpClient(fetch, { headers: GATEWAY_KEYS, trace, showSecrets }))
      return events[0]
    }

    expect(await traced(false)).toMatchObject({
      headers: Object.fromEntries(Object.keys(GATEWAY_KEYS).map((name) => [name, "***"])),
      secretHeaders: Object.keys(GATEWAY_KEYS).map((name) => name.toLowerCase()),
    })
    expect(await traced(true)).toMatchObject({ headers: GATEWAY_KEYS })
  })

  it("are masked in a request the CLI prints", () => {
    expect(maskHeaders({ ...GATEWAY_KEYS, "X-Tenant": "tenant-7" }, false)).toEqual({
      ...Object.fromEntries(Object.keys(GATEWAY_KEYS).map((name) => [name, "***"])),
      "X-Tenant": "tenant-7",
    })
  })
})
