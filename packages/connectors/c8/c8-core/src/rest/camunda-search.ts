import type { CamundaTransport } from "../port/camunda-transport.js"
import { JsonObject } from "./json-object.js"
import { MissingResources } from "./missing-resources.js"
import { MOST_ROWS, PastTheCapError } from "./past-the-cap-error.js"
import { Present } from "./present.js"
import type { Rows, SearchFilter, SearchPage, Window } from "./views.js"

type Parse<Item> = (json: JsonObject) => Item
export type Enough<Item> = (page: readonly Item[]) => boolean

interface Walk<Item> {
  readonly enough?: Enough<Item>
  readonly expects?: number
}

const PAGE_SIZE = 500

export const MOST_KEYS = 1_000

export const MOST_PAGES = MOST_ROWS / PAGE_SIZE

export class CamundaSearch {
  constructor(private readonly http: CamundaTransport) {}

  async page<Item>(
    path: string,
    query: SearchFilter,
    window: Window,
    parse: Parse<Item>,
  ): Promise<SearchPage<Item>> {
    const answer = await this.http.post(path, {
      ...query,
      page: { limit: window.limit, ...Present.fields({ after: window.after }) },
    })
    const page = JsonObject.of(answer, path).object("page")
    return {
      items: JsonObject.itemsOf(answer, path).map(parse),
      total: page.requiredNumber("totalItems"),
      capped: page.flag("hasMoreTotalItems"),
      ...Present.fields({ endCursor: page.optionalString("endCursor") }),
    }
  }

  async allAfter<Item>(
    path: string,
    query: SearchFilter,
    parse: Parse<Item>,
    what: string,
  ): Promise<readonly Item[]> {
    return PastTheCapError.whole(await this.rowsAfter(path, query, parse), what)
  }

  async rowsAfter<Item>(
    path: string,
    query: SearchFilter,
    parse: Parse<Item>,
    { enough = () => false, expects = 0 }: Walk<Item> = {},
  ): Promise<Rows<Item>> {
    const pageSize = Math.max(PAGE_SIZE, expects + 1)
    const items: Item[] = []
    let after: string | undefined
    for (;;) {
      const room = MOST_ROWS - items.length
      const limit = room > pageSize ? pageSize : room + 1
      const page = await this.page(path, query, { limit, ...Present.fields({ after }) }, parse)
      items.push(...page.items.slice(0, room))
      if (page.items.length > room) {
        return { items, cut: true }
      }
      if (page.items.length < limit || page.endCursor === undefined || enough(page.items)) {
        return { items, cut: false }
      }
      after = page.endCursor
    }
  }

  async inChunks<Item>(
    keys: readonly string[],
    read: (chunk: readonly string[]) => Promise<Rows<Item>>,
  ): Promise<Rows<Item>> {
    const chunks = Array.from({ length: Math.ceil(keys.length / MOST_KEYS) }, (_, index) =>
      keys.slice(index * MOST_KEYS, (index + 1) * MOST_KEYS),
    )
    const rows = await Promise.all(chunks.map((chunk) => read(chunk)))
    return { items: rows.flatMap((row) => row.items), cut: rows.some((row) => row.cut) }
  }

  async allFrom<Item>(
    path: string,
    query: SearchFilter,
    parse: Parse<Item>,
    what: string,
  ): Promise<readonly Item[]> {
    return PastTheCapError.whole(await this.rowsFrom(path, query, parse), what)
  }

  async unlessMissing<Result>(read: () => Promise<Result>): Promise<Result | undefined> {
    try {
      return await read()
    } catch (error: unknown) {
      if (MissingResources.named(this.http.failure(error))) {
        return undefined
      }
      throw error
    }
  }

  private async rowsFrom<Item>(
    path: string,
    query: SearchFilter,
    parse: Parse<Item>,
  ): Promise<Rows<Item>> {
    const items: Item[] = []
    for (;;) {
      const answer = await this.http.post(path, {
        ...query,
        page: { from: items.length, limit: PAGE_SIZE },
      })
      const rows = JsonObject.itemsOf(answer, path).map(parse)
      items.push(...rows)
      if (rows.length < PAGE_SIZE) {
        return { items, cut: false }
      }
      if (items.length >= MOST_ROWS) {
        return { items, cut: CamundaSearch.holdsMore(answer, path, items.length) }
      }
    }
  }

  private static holdsMore(answer: unknown, path: string, read: number): boolean {
    const page = JsonObject.of(answer, path).object("page")
    return page.flag("hasMoreTotalItems") || page.requiredNumber("totalItems") > read
  }
}
