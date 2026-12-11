import { maskSecrets, secretForms } from "@miragon/pulse-http"
import type { EngineCredentials } from "@miragon/pulse-runtime-view/ports"

export class SecretTexts {
  static readonly NONE = new SecretTexts([])

  private constructor(private readonly forms: readonly string[]) {}

  static of(credentials: EngineCredentials): SecretTexts {
    return credentials.kind === "clientCredentials"
      ? new SecretTexts(secretForms([credentials.clientSecret]))
      : SecretTexts.NONE
  }

  masked(text: string): string {
    return maskSecrets(text, this.forms)
  }
}
