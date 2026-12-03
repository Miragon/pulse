export class SharedReads {
  private readonly shared = new Map<string, Promise<unknown>>()

  read<Answer>(key: string, read: () => Promise<Answer>): Promise<Answer> {
    const known = this.shared.get(key) as Promise<Answer> | undefined
    if (known === undefined) {
      return this.start(key, read)
    }
    return known.catch(() => this.read(key, read))
  }

  private start<Answer>(key: string, read: () => Promise<Answer>): Promise<Answer> {
    const answer = SharedReads.started(read)
    this.shared.set(key, answer)
    answer.catch(() => this.shared.delete(key))
    return answer
  }

  private static async started<Answer>(read: () => Promise<Answer>): Promise<Answer> {
    return read()
  }
}
