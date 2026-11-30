/**
 * Offset paging behind the engine contract's cursor (`PageRequest`, `Page` of
 * @miragon/pulse-engine-core): the cursor is the offset of the next row, and one row more than the
 * page is asked for, so a page tells whether another follows without a count. A search that drops
 * rows of the engine's answer fills its page with `FillingPages` (`filling-pages.ts`), whose first
 * window is this one.
 */

import { type Page, PageCursor, type PageRequest } from "@miragon/pulse-engine-core"
import type { OffsetWindow } from "../port.js"

/** The window's home is the port's paging, where `TiedPages` of the main entry reads it too. */
export type { OffsetWindow }

/** The offset a cursor of this paging names, undefined for any other cursor. */
function offsetOf(cursor: string): number | undefined {
  const offset = Number(cursor)
  return Number.isSafeInteger(offset) && offset >= 0 ? offset : undefined
}

/**
 * True for a cursor this paging hands out, the offset of a row, as the instance search's pages
 * name theirs: what a surface checks a cursor a caller typed by before it reads, since
 * {@link OffsetPaging.window} fails any other only once a search asks for its window, which may
 * follow another read.
 */
export function isOffsetCursor(cursor: string): boolean {
  return offsetOf(cursor) !== undefined
}

/** A page by its offset. */
export class OffsetPaging {
  constructor(private readonly page: PageRequest) {}

  /**
   * The rows to ask for: the page from its offset and one more. A cursor that is no offset of
   * this paging fails as a `RangeError`.
   */
  window(): OffsetWindow {
    return { firstResult: this.offset(), maxResults: this.page.limit + 1 }
  }

  /**
   * The page of `rows` (read by {@link window}), its items by `toItems`, one per row, and the next
   * cursor if more follow.
   */
  pageOf<Row, Item>(
    rows: readonly Row[],
    toItems: (pageRows: readonly Row[]) => readonly Item[],
  ): Page<Item> {
    const items = toItems(rows.slice(0, this.page.limit))
    if (rows.length <= this.page.limit) {
      return { items }
    }
    return { items, next: PageCursor(String(this.offset() + this.page.limit)) }
  }

  private offset(): number {
    const cursor = this.page.after
    if (cursor === undefined) {
      return 0
    }
    const offset = offsetOf(cursor)
    if (offset === undefined) {
      throw new RangeError(`"${cursor}" is not a page cursor of this engine`)
    }
    return offset
  }
}
