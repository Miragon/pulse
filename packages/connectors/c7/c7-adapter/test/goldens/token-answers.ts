import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import type { EngineAnswer, EngineReply, SentRequest } from "./loopback-engine.js"

export const TOKEN_PATH = "/realms/pulse/protocol/openid-connect/token"

function tokenAnswer(token: string): EngineReply {
  return {
    body: {
      access_token: token,
      expires_in: 300,
      refresh_expires_in: 0,
      token_type: "Bearer",
      "not-before-policy": 0,
      scope: "profile email",
    },
  }
}

export const issuing =
  (token: string, engine: EngineAnswer): EngineAnswer =>
  (request: SentRequest) =>
    request.target === TOKEN_PATH ? tokenAnswer(token) : engine(request)

export const clientCredentials = (origin: string): EngineCredentials => ({
  kind: "clientCredentials",
  tokenEndpoint: `${origin}${TOKEN_PATH}`,
  clientId: "pulse-reader",
  clientSecret: "reader-secret",
  audience: "engine-rest",
})
