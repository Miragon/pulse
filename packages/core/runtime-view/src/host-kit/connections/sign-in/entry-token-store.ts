import type { TokenRecord, TokenStore } from "@miragon/pulse-http/oauth"
import type { EngineTarget } from "../engine-target.js"
import type { SignInEntries, SignInEntry } from "./sign-in-entries.js"

export class EntryTokenStore implements TokenStore {
  private tail: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly entries: SignInEntries,
    private readonly target: EngineTarget,
    private readonly entry: Omit<SignInEntry, "record">,
  ) {}

  async read(): Promise<TokenRecord | undefined> {
    return (await this.entries.read(this.target, this.entry.identity))?.record
  }

  async write(_key: string, record: TokenRecord): Promise<void> {
    await this.entries.write(this.target, { ...this.entry, record })
  }

  exclusive<T>(_key: string, work: () => Promise<T>): Promise<T> {
    const turn = this.tail.then(work)
    this.tail = turn.catch(() => undefined)
    return turn
  }
}
