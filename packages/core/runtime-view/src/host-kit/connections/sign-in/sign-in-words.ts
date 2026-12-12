import { type CallbackProblem, TokenFailure } from "@miragon/pulse-http/oauth"

const REDIRECT = "http://127.0.0.1/callback"

export class SignInWords {
  static callback(problem: CallbackProblem): string {
    switch (problem.problem) {
      case "state":
        return "The sign-in answer belongs to another sign-in. Sign in again."
      case "iss":
        return "The sign-in answer came from another issuer than the profile's, so Pulse dropped it. Close other sign-in tabs and sign in again."
      case "no-code":
        return "The sign-in answer carried no authorization code. Sign in again."
      case "error":
        return problem.error === "access_denied"
          ? "The login service denied the sign-in (access_denied)."
          : `The login service refused the sign-in (${problem.error}). Check the client ID, the redirect URI ${REDIRECT} registered for it, PKCE and the scopes.`
    }
  }

  static failure(error: unknown, where: string): string {
    if (error instanceof TokenFailure) {
      return SignInWords.tokenFailure(error, where)
    }
    const code = SignInWords.codeOf(error)
    if (code === "EADDRINUSE") {
      return "The port of the sign-in's callback is in use: free it, or set auth.redirectPort to another port the client may redirect to."
    }
    const reason = error instanceof Error ? error.message : String(error)
    return `Pulse could not sign you in: ${reason}`
  }

  private static tokenFailure(failure: TokenFailure, where: string): string {
    const code = failure.code ?? `HTTP ${String(failure.status ?? 0)}`
    switch (failure.kind) {
      case "client":
        return `The login service refused the client (${code}). Check that the profile's auth.clientId names a public client that may sign in with PKCE.`
      case "grant":
        return `The login service refused the authorization code (${code}). Sign in again.`
      case "scope":
        return `The login service refused the scopes in the profile (${code}).`
      case "unreachable":
      case "timeout":
        return `Cannot reach the login service at ${where}.`
      default:
        return `The login service at ${where} gave no token (${code}).`
    }
  }

  private static codeOf(error: unknown): unknown {
    return typeof error === "object" && error !== null && "code" in error ? error.code : undefined
  }
}
