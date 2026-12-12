import {
  basicCredential,
  bearerCredential,
  createHttp,
  type Credential,
  CredentialError,
  type CredentialProblem,
  type Http,
  MAX_ANSWER_BYTES,
  noCredential,
} from "@miragon/pulse-http"
import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { ClientTokens } from "./client-tokens.js"
import { EngineRequestError } from "./engine-request-error.js"

export interface EngineWireOptions {
  readonly url: string
  readonly credentials: EngineCredentials
  readonly writes: boolean
  readonly send: typeof fetch
  readonly timeoutMs?: number
  readonly tokens?: ClientTokens
}

const TIMEOUT_MS = 60_000

const CREDENTIAL_PROBLEMS: Readonly<Record<CredentialProblem, string>> = {
  "user-colon": "The user name holds a colon, which basic authentication cannot send",
  "control-character": "The user name or password holds a control character",
  "token-syntax": "The token cannot be sent",
}

export class EngineWire {
  static of(options: EngineWireOptions): Http | EngineRequestError {
    try {
      const timeoutMs = options.timeoutMs ?? TIMEOUT_MS
      const send = options.send
      return createHttp(
        {
          url: options.url,
          credential: EngineWire.credentialOf(options, timeoutMs),
          timeoutMs,
          maxAnswerBytes: MAX_ANSWER_BYTES,
          readOnly: !options.writes,
        },
        { fetch: (input, init) => send(input, init), now: () => Date.now() },
      )
    } catch (error: unknown) {
      return EngineWire.unusable(error)
    }
  }

  private static credentialOf(options: EngineWireOptions, timeoutMs: number): Credential {
    const { credentials } = options
    switch (credentials.kind) {
      case "none":
        return noCredential
      case "basic":
        return basicCredential(credentials.username, credentials.password)
      case "clientCredentials": {
        const tokens = options.tokens ?? new ClientTokens(options.send)
        return bearerCredential(tokens.of(options.url, credentials, timeoutMs))
      }
      case "signedIn":
        return bearerCredential(credentials.tokens)
    }
  }

  private static unusable(error: unknown): EngineRequestError {
    if (error instanceof CredentialError) {
      return EngineRequestError.unusable(CREDENTIAL_PROBLEMS[error.problem], { cause: error })
    }
    const reason = error instanceof Error ? error.message : String(error)
    return EngineRequestError.unusable(`The engine URL cannot be used: ${reason}`, {
      cause: error,
    })
  }
}
