export class PageHolds {
  private readonly holding = new Set<string>()

  get isHeld(): boolean {
    return this.holding.size > 0
  }

  hold(page: string, held: boolean): boolean {
    if (held) {
      this.holding.add(page)
    } else {
      this.holding.delete(page)
    }
    return this.isHeld
  }

  release(page: string): boolean {
    return this.holding.delete(page) && !this.isHeld
  }
}
