import { createHash } from "node:crypto"
import { once } from "node:events"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import type { SignInSecrets } from "../../../../src/host-kit/connections/sign-in/sign-in-entries.js"

export interface TokenRequest {
  readonly form: Readonly<Record<string, string>>
}

export interface Answer {
  readonly status?: number
  readonly body: unknown
}

export const REALM = "/realms/ops"

function base64Url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url")
}

export function idToken(user: string): string {
  const header = base64Url(JSON.stringify({ alg: "none" }))
  return `${header}.${base64Url(JSON.stringify({ preferred_username: user, sub: "u-1" }))}.sig`
}

export class FakeLoginService {
  readonly tokenRequests: TokenRequest[] = []
  readonly revoked: string[] = []
  readonly authorizations: URL[] = []
  discovery: (issuer: string) => Answer = (issuer) => ({ body: FakeLoginService.document(issuer) })
  answerToken: (request: TokenRequest) => Answer = (request) => this.issue(request)
  private issued = 0

  private constructor(private readonly server: Server) {}

  static async start(): Promise<FakeLoginService> {
    const server = createServer()
    const service = new FakeLoginService(server)
    server.on("request", (request: IncomingMessage, response: ServerResponse) => {
      void service.handle(request, response)
    })
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    return service
  }

  get issuer(): string {
    const { port } = this.server.address() as AddressInfo
    return `http://127.0.0.1:${String(port)}${REALM}`
  }

  get tokenEndpoint(): string {
    return `${this.issuer}/protocol/openid-connect/token`
  }

  get authorizationEndpoint(): string {
    return `${this.issuer}/protocol/openid-connect/auth`
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => {
        resolve()
      })
      this.server.closeAllConnections()
    })
  }

  issue(request: TokenRequest): Answer {
    this.issued += 1
    const n = String(this.issued)
    const verifier = request.form.code_verifier
    const challenge = verifier === undefined ? undefined : this.challengeOf(verifier)
    if (request.form.grant_type === "authorization_code" && challenge !== this.challenge()) {
      return { status: 400, body: { error: "invalid_grant" } }
    }
    return {
      body: {
        access_token: `access-${n}`,
        refresh_token: `refresh-${n}`,
        expires_in: 300,
        token_type: "Bearer",
        id_token: idToken("demo"),
      },
    }
  }

  private challenge(): string | null {
    return this.authorizations.at(-1)?.searchParams.get("code_challenge") ?? null
  }

  private challengeOf(verifier: string): string {
    return createHash("sha256").update(verifier).digest("base64url")
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", this.issuer)
    const parts: Buffer[] = []
    for await (const part of request) parts.push(part as Buffer)
    const form = Object.fromEntries(new URLSearchParams(Buffer.concat(parts).toString("utf8")))
    const answer = this.answerOf(url.pathname, form)
    response.writeHead(answer.status ?? 200, { "Content-Type": "application/json" })
    response.end(JSON.stringify(answer.body))
  }

  private answerOf(path: string, form: Record<string, string>): Answer {
    if (path === `${REALM}/.well-known/openid-configuration`) {
      return this.discovery(this.issuer)
    }
    if (path === `${REALM}/protocol/openid-connect/token`) {
      const request = { form }
      this.tokenRequests.push(request)
      return this.answerToken(request)
    }
    if (path === `${REALM}/protocol/openid-connect/revoke`) {
      this.revoked.push(form.token ?? "")
      return { body: {} }
    }
    return { status: 404, body: { error: "not_found" } }
  }

  private static document(issuer: string): Record<string, unknown> {
    return {
      issuer,
      authorization_endpoint: `${issuer}/protocol/openid-connect/auth`,
      token_endpoint: `${issuer}/protocol/openid-connect/token`,
      revocation_endpoint: `${issuer}/protocol/openid-connect/revoke`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_basic"],
    }
  }
}

export class MemorySecrets implements SignInSecrets {
  readonly values = new Map<string, string>()

  get(key: string): Promise<string | undefined> {
    return Promise.resolve(this.values.get(key))
  }

  store(key: string, value: string): Promise<void> {
    this.values.set(key, value)
    return Promise.resolve()
  }

  delete(key: string): Promise<void> {
    this.values.delete(key)
    return Promise.resolve()
  }
}
