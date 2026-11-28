/**
 * What the page's frame tells about the session while a view shows: that it ended (a call found
 * it gone), that a sign-in in another tab replaced it with one the page cannot go on with, or that
 * a sign-out did not go through. One notice at a time, the latest, withdrawn where it no longer
 * holds (a call went through on a renewed session); the frame reads it with `useSyncExternalStore`.
 */
export type PageNotice = "ended" | "changed" | "sign-out-failed"

export class PageNotices {
  private notice: PageNotice | undefined = undefined
  private readonly listeners = new Set<() => void>()

  readonly current = (): PageNotice | undefined => this.notice

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  show(notice: PageNotice): void {
    this.set(notice)
  }

  /** Withdraws the notice where it is one of `notices`. */
  withdraw(...notices: readonly PageNotice[]): void {
    if (this.notice !== undefined && notices.includes(this.notice)) this.set(undefined)
  }

  private set(notice: PageNotice | undefined): void {
    if (this.notice === notice) return
    this.notice = notice
    for (const listener of this.listeners) listener()
  }
}
