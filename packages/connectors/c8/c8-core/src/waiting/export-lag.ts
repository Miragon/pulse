interface Shown {
  readonly what: string
  readonly since: number
}

export class ExportLag {
  static readonly MS = 10_000

  private shown: Shown | undefined

  constructor(private readonly now: () => number) {}

  isOutlastedBy(what: string): boolean {
    const at = this.now()
    if (this.shown?.what !== what) {
      this.shown = { what, since: at }
    }
    return at - this.shown.since >= ExportLag.MS
  }

  clear(): void {
    this.shown = undefined
  }
}
