import {
  basicCredential,
  bearerCredential,
  type Credential,
  noCredential,
} from "@miragon/pulse-http"
import type { EngineConnection, EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import type { ClientCredentialsSources } from "./client-credentials-sources.js"
import type { TokenSent } from "./wire-reason.js"

export class WireCredentials {
  static of(
    connection: EngineConnection,
    sources: ClientCredentialsSources,
    deadlineMs: number,
  ): Credential {
    const credentials = connection.credentials
    switch (credentials.kind) {
      case "none":
        return noCredential
      case "basic":
        return basicCredential(credentials.username, credentials.password)
      case "clientCredentials":
        return bearerCredential(sources.of(connection.endpoint, credentials, deadlineMs))
      case "signedIn":
        return bearerCredential(credentials.tokens)
    }
  }

  static tokenOf(credentials: EngineCredentials): TokenSent | undefined {
    switch (credentials.kind) {
      case "clientCredentials":
        return { endpoint: credentials.tokenEndpoint, sender: "client" }
      case "signedIn":
        return { endpoint: credentials.tokenEndpoint, sender: "signIn" }
      default:
        return undefined
    }
  }
}
