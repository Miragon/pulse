import type { AccessTokens } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { C8Adapter } from "../../src/index.js"
import { jsonAnswer, REST_URL } from "../support/fake-camunda-rest.js"

const TOKENS: AccessTokens = {
  renewable: true,
  token: () => Promise.resolve("access-1"),
  rejected: () => Promise.resolve(false),
}

describe("a signed-in credential, which a host hands the C8 adapter as any wire takes it", () => {
  test("goes out as the bearer token of its source", async () => {
    const sent: (string | null)[] = []
    const adapter = new C8Adapter(
      (input, init) => {
        sent.push(new Request(input, init).headers.get("Authorization"))
        return Promise.resolve(jsonAnswer({ gatewayVersion: "8.10.8" }))
      },
      () => 0,
    )

    await adapter
      .runtime({
        endpoint: REST_URL,
        credentials: {
          kind: "signedIn",
          tokens: TOKENS,
          tokenEndpoint: "https://login.test/token",
        },
      })
      .describeEngine()

    expect(sent).toEqual(["Bearer access-1"])
  })
})
