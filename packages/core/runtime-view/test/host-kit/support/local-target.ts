import type { EngineTarget, OAuthLogin } from "../../../src/host-kit/connections/engine-target.js"

export const OAUTH_LOGIN: OAuthLogin = {
  issuer: "https://login.example.com/realms/ops",
  clientId: "pulse",
  namesClientSecret: false,
}

export const LOCAL_TARGET: EngineTarget = {
  name: "local",
  engine: "c7",
  endpoint: "http://localhost:8080/engine-rest",
  auth: { kind: "none" },
  source: { kind: "default" },
}
