interface Shared {
  readonly part: object
  readonly answer: Promise<unknown>
}

type Kept<Answer> = (answer: Answer) => boolean

export class SharedReads<Key = string> {
  private readonly shared = new Map<Key, Shared>()

  has(key: Key): boolean {
    return this.shared.has(key)
  }

  othersOf<Answer>(key: Key, part: object): Promise<Answer> | undefined {
    const known = this.shared.get(key)
    return known === undefined || known.part === part
      ? undefined
      : (known.answer as Promise<Answer>)
  }

  read<Answer>(
    key: Key,
    read: () => Promise<Answer>,
    part: object = {},
    kept: Kept<Answer> = () => true,
  ): Promise<Answer> {
    const known = this.shared.get(key)
    if (known === undefined) {
      const answer = SharedReads.started(read)
      this.share(key, answer, part, kept)
      return answer
    }
    const answer = known.answer as Promise<Answer>
    if (known.part === part) {
      return answer
    }
    return answer.catch(() => this.read(key, read, part, kept))
  }

  share<Answer>(
    key: Key,
    answer: Promise<Answer>,
    part: object,
    kept: Kept<Answer> = () => true,
  ): void {
    this.shared.set(key, { part, answer })
    answer.then(
      (value) => {
        if (!kept(value)) {
          this.shared.delete(key)
        }
      },
      () => this.shared.delete(key),
    )
  }

  private static async started<Answer>(read: () => Promise<Answer>): Promise<Answer> {
    return read()
  }
}
