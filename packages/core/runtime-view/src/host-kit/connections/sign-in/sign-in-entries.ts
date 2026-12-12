import type { TokenRecord } from "@miragon/pulse-http/oauth"
import type { EngineTarget } from "../engine-target.js"

export interface SignInSecrets {
  get(key: string): PromiseLike<string | undefined>
  store(key: string, value: string): PromiseLike<void>
  delete(key: string): PromiseLike<void>
}

export interface SignInEntry {
  readonly identity: string
  readonly origin: string
  readonly signedInAt: number
  readonly tokenEndpoint: string
  readonly revocationEndpoint?: string
  readonly clientId: string
  readonly record: TokenRecord
}

const PREFIX = "pulse.signIn"

export class SignInEntries {
  constructor(private readonly secrets: SignInSecrets) {}

  keyOf(target: EngineTarget): string {
    const scope = target.source.kind === "default" ? "default" : target.source.path
    return `${PREFIX}.${scope}::${target.name}`
  }

  async read(target: EngineTarget, identity: string): Promise<SignInEntry | undefined> {
    const entry = await this.stored(target)
    return entry?.identity === identity ? entry : undefined
  }

  async stored(target: EngineTarget): Promise<SignInEntry | undefined> {
    const text = await this.secrets.get(this.keyOf(target))
    return text === undefined ? undefined : SignInEntries.parsed(text)
  }

  async write(target: EngineTarget, entry: SignInEntry): Promise<void> {
    await this.secrets.store(this.keyOf(target), JSON.stringify(entry))
  }

  async remove(target: EngineTarget): Promise<void> {
    await this.secrets.delete(this.keyOf(target))
  }

  private static parsed(text: string): SignInEntry | undefined {
    try {
      const entry = JSON.parse(text) as Partial<SignInEntry> | null
      return SignInEntries.fits(entry) ? (entry as SignInEntry) : undefined
    } catch {
      return undefined
    }
  }

  private static fits(entry: Partial<SignInEntry> | null): boolean {
    const texts = [entry?.identity, entry?.origin, entry?.tokenEndpoint, entry?.clientId]
    return (
      texts.every((value) => typeof value === "string") &&
      typeof entry?.signedInAt === "number" &&
      typeof entry.record?.accessToken === "string" &&
      typeof entry.record.receivedAt === "number"
    )
  }
}
