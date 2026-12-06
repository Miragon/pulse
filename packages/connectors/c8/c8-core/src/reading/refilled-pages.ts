import type { Page, PageRequest } from "@miragon/pulse-engine-core"
import { PageCursors } from "../mapping/page-cursors.js"
import { PastTheCapError, type SearchPage, type Window } from "../rest/index.js"

const MOST_SKIPPED = 100

export interface RefilledSearch<View, Item> {
  readonly skipped: string
  read(window: Window): Promise<SearchPage<View>>
  named(views: readonly View[]): Promise<readonly Item[]>
}

export class RefilledPages {
  static async of<View, Item>(
    search: RefilledSearch<View, Item>,
    page: PageRequest,
  ): Promise<Page<Item>> {
    const items: Item[] = []
    let seen = PageCursors.seenBefore(page.after)
    let skipped = 0
    let window = PageCursors.windowOf(page.limit, page.after)
    for (;;) {
      const answer = await search.read(window)
      const named = await search.named(answer.items)
      items.push(...named)
      seen += answer.items.length
      skipped += answer.items.length - named.length
      const after = RefilledPages.afterOf(answer, window, seen)
      if (after === undefined) {
        return { items }
      }
      if (items.length >= page.limit) {
        return { items, next: PageCursors.next(seen, after) }
      }
      RefilledPages.refillable(skipped, search.skipped)
      window = { limit: page.limit - items.length, after }
    }
  }

  private static afterOf<View>(
    answer: SearchPage<View>,
    window: Window,
    seen: number,
  ): string | undefined {
    const more = answer.items.length === window.limit && (answer.capped || seen < answer.total)
    return more ? answer.endCursor : undefined
  }

  private static refillable(skipped: number, what: string): void {
    if (skipped > MOST_SKIPPED) {
      throw new PastTheCapError(
        `The cluster lists more than ${String(MOST_SKIPPED)} ${what} before a page fills, more than Pulse skips for one page.`,
      )
    }
  }
}
