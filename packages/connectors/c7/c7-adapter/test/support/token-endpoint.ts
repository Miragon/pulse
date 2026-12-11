import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import type { ClientCredentials } from "../../src/engine-rest/http/client-tokens.js"
import { C7Adapter } from "../../src/index.js"
import { jsonAnswer, REST_URL } from "./fake-engine-rest.js"

export const TOKEN_URL = "https://login.test/oauth/token"
export const SECRET = "s3cret-of-the-client"
export const CREDENTIALS: ClientCredentials = {
  kind: "clientCredentials",
  tokenEndpoint: TOKEN_URL,
  clientId: "pulse",
  clientSecret: SECRET,
  audience: "engine-rest",
  scopes: ["read", "more"],
}

export const MINUTE_MS = 60_000

export const TELEMETRY = { product: { name: "CIB seven", version: "3.0.0" } }

export class LoginService {
  now = 1_000_000

  readonly tokenForms: URLSearchParams[] = []

  readonly engineAuthorizations: (string | null)[] = []

  answerToken: () => Response | Promise<Response> = () =>
    jsonAnswer({ access_token: `token-${String(this.tokenForms.length)}`, expires_in: 3600 })

  answerEngine: (authorization: string | null) => Response = () => jsonAnswer(TELEMETRY)

  readonly adapter = new C7Adapter(
    (input, init) => this.answered(new Request(input, init)),
    () => this.now,
  )

  read(credentials: EngineCredentials = CREDENTIALS, timeoutMs?: number): Promise<unknown> {
    return this.adapter
      .runtime({
        endpoint: REST_URL,
        credentials,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      })
      .describeEngine()
      .then(
        () => "answered",
        (error: unknown) => error,
      )
  }

  private async answered(request: Request): Promise<Response> {
    if (!request.url.startsWith(TOKEN_URL)) {
      const authorization = request.headers.get("Authorization")
      this.engineAuthorizations.push(authorization)
      return this.answerEngine(authorization)
    }
    this.tokenForms.push(new URLSearchParams(await request.text()))
    return this.answerToken()
  }
}
