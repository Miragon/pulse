/**
 * The open incidents at one element of a diagram as one list (`searchIncidents` of the engine
 * contract with `elementId`): Camunda 7 raises an incident at the element and, where it repeats as
 * a multi-instance activity, at its multi-instance body, which it names by an id of its own
 * (`multiInstanceBodyOf`), and `GET /incident` takes one activity id, so the element's list and its
 * body's are paged apart, each newest first and then by id by `TiedPages` from a place of its own
 * (its runs of up to 500 rows raised at one instant read whole, a longer run at plain offsets), each
 * page dropping what the search drops and filling from further windows. The page merges both lists
 * newest first and then by id, the order each list keeps, and its cursor names where each list goes
 * on: `<element>,<body>`, a cursor of `TiedPages` or `-` for a list read to its end, so every
 * incident of either list comes once, across pages too, with the bound `TiedPages` holds where the
 * database orders a run of more than 500 anew. Where a list's page stops at the bound of its
 * requests with items to come, the merged page ends before them, short or even empty, its cursor
 * where that list goes on, so no incident of another list is taken before an older one of it.
 * The body's list holds none on most elements: its first page asks one window, and later pages
 * none. The job search pages an element's jobs and its body's the same way (`job-search.ts`),
 * without retries first and then by id, an order without ties, so each row is a run of its own.
 *
 * Beyond the contract, the search of one process (a key in one tenant) whose key holds others
 * reads the versions it names alone, each by its id (`versionsPage`; `GET /incident` names one
 * version, and no tenant where there is none, so the engine reads none of another tenant's
 * incidents), and merges the lists of every version: its cursor names each version's places,
 * `<id>=<places>` joined by `;` (the id percent-encoded, a version read to its end left out), and a
 * later page reads the versions its cursor names that are still among those named, since a version
 * named since holds no incident older than the page before. Without an element a version holds one
 * list, its places one. A cursor that is none of the paging asked for (a version's for one scope,
 * or one scope's for the versions) fails as a `RangeError` before anything is read.
 */

import { type Page, PageCursor, type PageRequest } from "@miragon/pulse-engine-core"
import { type CursoredItem, type TiedRead, TiedPages } from "../tied-pages.js"

/** What separates the places of a scope's lists in a cursor. */
const SEPARATOR = ","

/** What separates the versions of a cursor. */
const VERSIONS = ";"

/** What separates a version's id from its places. */
const AT = "="

/** The place of a list read to its end. */
const END = "-"

/** Where a list's next page starts: its first row (undefined), a cursor of it, or past its end. */
type Place = PageCursor | undefined | typeof END

/** Whether the first item comes before the second in the merged list. */
export type Precedes<Item> = (left: Item, right: Item) => boolean

/** The lists of one scope, the element's and its body's, or one without an element. */
export type Lists<Item> = readonly TiedRead<Item>[]

/** What a page reads: a scope's lists, the version it names (none for one scope), their places. */
interface Scope<Item> {
  readonly version?: string
  readonly lists: Lists<Item>
  readonly places: readonly Place[]
}

function foreign(after: string): RangeError {
  return new RangeError(`"${after}" is not a page cursor of this engine`)
}

/** Whether `text` spells the places of `count` lists: each a cursor of `TiedPages` or the end. */
function holdsPlaces(text: string, count: number): boolean {
  const parts = text.split(SEPARATOR)
  return parts.length === count && parts.every((part) => part === END || TiedPages.isCursor(part))
}

/** The places of `count` lists in `text`, a part of the cursor `after`. */
function placesIn(text: string, count: number, after: string): readonly Place[] {
  if (!holdsPlaces(text, count)) throw foreign(after)
  return text.split(SEPARATOR).map((part) => (part === END ? END : PageCursor(part)))
}

/** The id a cursor spells percent-encoded; none where it is no such spelling. */
function decoded(text: string): string | undefined {
  try {
    return decodeURIComponent(text)
  } catch {
    return undefined
  }
}

/** A version of a cursor: its id and its places, still spelled. */
interface VersionPlaces {
  readonly id: string
  readonly places: string
}

/** The versions the cursor `after` names, each once, and where each goes on. */
function versionsIn(after: PageCursor): readonly VersionPlaces[] {
  const named = after.split(VERSIONS).map((entry) => {
    const [spelled, places, ...more] = entry.split(AT)
    const id = spelled === undefined ? undefined : decoded(spelled)
    if (!id || places === undefined || more.length > 0) throw foreign(after)
    return { id, places }
  })
  if (new Set(named.map(({ id }) => id)).size !== named.length) throw foreign(after)
  return named
}

/** A list's page in the merge: the items the merged page has not taken yet, and where it goes on. */
class ListHead<Item> {
  private taken = 0

  constructor(private readonly page: Page<CursoredItem<Item>>) {}

  /** The list's next item on its page; none where the page has none left. */
  get first(): Item | undefined {
    return this.page.items[this.taken]?.item
  }

  /** Whether the list's next item lies past its page, which the merged page must not pass. */
  get waits(): boolean {
    return this.first === undefined && this.page.next !== undefined
  }

  /** The merged page took the list's next item. */
  advance(): void {
    this.taken += 1
  }

  /** Where the list goes on: its next item on the page, else its page's cursor, else its end. */
  get place(): string {
    return this.page.items[this.taken]?.at ?? this.page.next ?? END
  }
}

/** The item that comes next and the list it heads, none where every page is taken. */
function nextOf<Item>(
  heads: readonly ListHead<Item>[],
  precedes: Precedes<Item>,
): { readonly head: ListHead<Item>; readonly item: Item } | undefined {
  let next: { readonly head: ListHead<Item>; readonly item: Item } | undefined
  for (const head of heads) {
    const item = head.first
    if (item !== undefined && (next === undefined || precedes(item, next.item))) {
      next = { head, item }
    }
  }
  return next
}

/** The page of the list `read` finds from `place`; none past the list's end. */
function pageAt<Item>(
  read: TiedRead<Item>,
  place: Place,
  limit: number,
): Promise<Page<CursoredItem<Item>>> {
  if (place === END) return Promise.resolve({ items: [] })
  const paging = new TiedPages(place === undefined ? { limit } : { limit, after: place })
  return paging.cursoredPageOf(read)
}

/** The places of `lists` on a first page: each from its first row. */
function firstOf<Item>(lists: Lists<Item>): readonly Place[] {
  return lists.map(() => undefined)
}

/** Where each scope's lists go on, none where every list is read to its end. */
function cursorOf<Item>(
  read: readonly { readonly scope: Scope<Item>; readonly heads: readonly ListHead<Item>[] }[],
): PageCursor | undefined {
  const open = read.flatMap(({ scope, heads }) => {
    const places = heads.map((head) => head.place)
    if (places.every((place) => place === END)) return []
    const joined = places.join(SEPARATOR)
    return [scope.version === undefined ? joined : encodeURIComponent(scope.version) + AT + joined]
  })
  return open.length === 0 ? undefined : PageCursor(open.join(VERSIONS))
}

/** Pages the lists of one scope, or of each version of one process, as one, merged by `precedes`. */
export class ElementLists<Item> {
  constructor(private readonly precedes: Precedes<Item>) {}

  /**
   * Whether `after` is a cursor of one scope's `count` lists, which a surface checks a cursor a
   * caller typed by before it reads: `page` fails any other as a `RangeError`.
   */
  static isCursor(after: string, count: number): boolean {
    return holdsPlaces(after, count)
  }

  /** The page `page` asks for of the lists `lists` reads (the element's and its body's), merged. */
  async page(lists: Lists<Item>, page: PageRequest): Promise<Page<Item>> {
    const { after } = page
    const places = after === undefined ? firstOf(lists) : placesIn(after, lists.length, after)
    return this.merged([{ lists, places }], page.limit)
  }

  /**
   * The page `page` asks for of the lists of the versions `versions` names, each version's by
   * `listsOf`, merged: every version from its first rows without a cursor, else those the cursor
   * names that are among them.
   */
  async versionsPage(
    versions: readonly string[],
    listsOf: (version: string) => Lists<Item>,
    page: PageRequest,
  ): Promise<Page<Item>> {
    const asked = new Set(versions)
    const { after } = page
    const scopes =
      after === undefined
        ? [...asked].map((version) => {
            const lists = listsOf(version)
            return { version, lists, places: firstOf(lists) }
          })
        : versionsIn(after)
            .filter(({ id }) => asked.has(id))
            .map(({ id, places }) => {
              const lists = listsOf(id)
              return { version: id, lists, places: placesIn(places, lists.length, after) }
            })
    return this.merged(scopes, page.limit)
  }

  private async merged(scopes: readonly Scope<Item>[], limit: number): Promise<Page<Item>> {
    const read = await Promise.all(
      scopes.map(async (scope) => {
        const pages = await Promise.all(
          scope.lists.map((list, at) => pageAt(list, scope.places[at], limit)),
        )
        return { scope, heads: pages.map((listed) => new ListHead(listed)) }
      }),
    )
    const heads = read.flatMap((scoped) => scoped.heads)
    const items: Item[] = []
    while (items.length < limit && !heads.some((head) => head.waits)) {
      const next = nextOf(heads, this.precedes)
      if (next === undefined) break
      items.push(next.item)
      next.head.advance()
    }
    const next = cursorOf(read)
    return next === undefined ? { items } : { items, next }
  }
}
