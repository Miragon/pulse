export class FrameHolds {
  private readonly holding = new Set<string>()

  get isHeld(): boolean {
    return this.holding.size > 0
  }

  hold(frame: string, held: boolean): boolean {
    if (held) {
      this.holding.add(frame)
    } else {
      this.holding.delete(frame)
    }
    return this.isHeld
  }

  release(frame: string): boolean {
    return this.holding.delete(frame) && !this.isHeld
  }
}
