export class VersionWalk {
  private readonly unfound: Set<string>
  private found = 0
  private pages = 0

  constructor(keys: readonly string[]) {
    this.unfound = new Set(keys)
  }

  enough(page: readonly string[]): boolean {
    this.pages += 1
    for (const key of page) {
      if (this.unfound.delete(key)) {
        this.found += 1
      }
    }
    return this.unfound.size === 0 || this.found <= this.pages
  }
}
