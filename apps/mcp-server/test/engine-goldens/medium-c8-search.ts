import type { EngineReply } from "./fake-c8-cluster.js"
import { COUNTED } from "./medium-c8-world.js"
import {
  type Segment,
  type SortKey,
  sortedPageOf,
  type TimeBound,
  total,
} from "./medium-segments.js"

/**
 * A search of the medium Camunda 8 cluster (medium-c8-world.ts) as its route reads it: the filter's
 * fields, the sort and the page, each marked where the route read it, so a field, an operator, an
 * order or a page field the world would not answer as asked shows in `unread` and fails the golden
 * (request-counts-c8.golden.test.ts). A page is a cluster's: its rows, the total counted to 10,000
 * and `hasMoreTotalItems` beyond, and cursors that are the rows' offsets.
 */

type Json = Readonly<Record<string, unknown>>

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isScalar = (value: unknown): value is string | number =>
  typeof value === "string" || typeof value === "number"

/** A condition's values: a value, `$eq` or `$in`; undefined for any other operator. */
function valuesOf(condition: unknown): string[] | undefined {
  if (isScalar(condition)) return [String(condition)]
  if (!isRecord(condition) || Object.keys(condition).length !== 1) return undefined
  if (isScalar(condition.$eq)) return [String(condition.$eq)]
  const listed = condition.$in
  return Array.isArray(listed) && listed.every(isScalar) ? listed.map(String) : undefined
}

/** Where a page starts and how many rows it takes. */
export interface Window {
  readonly first: number
  readonly limit: number
}

/** The limit a cluster takes without one. */
const DEFAULT_LIMIT = 100

export class SearchBody {
  private readonly read = new Set<string>()

  constructor(private readonly body: Json) {}

  private get filter(): Json {
    return isRecord(this.body.filter) ? this.body.filter : {}
  }

  private get page(): Json {
    return isRecord(this.body.page) ? this.body.page : {}
  }

  /** A field's values by `$eq`, `$in` or the value itself; undefined where it names none. */
  values(name: string): string[] | undefined {
    const values = valuesOf(this.filter[name])
    if (values !== undefined) this.read.add(`filter.${name}`)
    return values
  }

  /** A field that names one value. */
  value(name: string): string | undefined {
    const values = this.values(name)
    if (values !== undefined && values.length !== 1) this.read.delete(`filter.${name}`)
    return values?.length === 1 ? values[0] : undefined
  }

  /** A field that is true or false. */
  flag(name: string): boolean | undefined {
    const condition = this.filter[name]
    if (typeof condition !== "boolean") return undefined
    this.read.add(`filter.${name}`)
    return condition
  }

  /**
   * A date field's range, `$gte` and `$lt` as a cluster takes them (a time window, #767 B3), as
   * the bounds of one time: from `$gte`, inclusive, to the millisecond before `$lt`; undefined
   * where the field names no such range, or another operator beside them.
   */
  range(name: string, time: string): TimeBound | undefined {
    const condition = this.filter[name]
    if (!isRecord(condition)) return undefined
    const { $gte, $lt, ...other } = condition
    const at = (value: unknown) => (typeof value === "string" ? Date.parse(value) : undefined)
    const [after, before] = [at($gte), at($lt)]
    if (Object.keys(other).length > 0 || (after === undefined && before === undefined)) {
      return undefined
    }
    this.read.add(`filter.${name}`)
    return {
      time,
      ...(after === undefined ? {} : { after }),
      ...(before === undefined ? {} : { before: before - 1 }),
    }
  }

  /** A field's `$exists`: whether it holds a value. */
  exists(name: string): boolean | undefined {
    const condition = this.filter[name]
    if (!isRecord(condition) || typeof condition.$exists !== "boolean") return undefined
    if (Object.keys(condition).length === 1) this.read.add(`filter.${name}`)
    return condition.$exists
  }

  /** Which of `orders` the search sorts by, as its fields and directions; -1 for none of them. */
  sortedBy(...orders: ReadonlyArray<ReadonlyArray<readonly [string, "ASC" | "DESC"]>>): number {
    const asked = JSON.stringify(this.body.sort ?? [])
    const at = orders.findIndex(
      (order) =>
        JSON.stringify(order.map(([field, direction]) => ({ field, order: direction }))) === asked,
    )
    if (at >= 0) this.read.add("sort")
    return at
  }

  /** A page by cursor: its limit, and where the cursor of the page before it ended. */
  cursor(): Window {
    this.read.add("page.limit").add("page.after")
    const { limit = DEFAULT_LIMIT, after } = this.page
    return { first: after === undefined ? 0 : Number(after), limit: Number(limit) }
  }

  /** A page by offset, as the statistics take one. */
  offset(): Window {
    this.read.add("page.limit").add("page.from")
    const { limit = DEFAULT_LIMIT, from = 0 } = this.page
    return { first: Number(from), limit: Number(limit) }
  }

  /** What the route did not read: a field of the filter or the page, a sort, any other part. */
  unread(): string[] {
    const parts = Object.keys(this.body).filter(
      (part) => part !== "filter" && part !== "page" && !(part === "sort" && this.read.has(part)),
    )
    const fields = (part: string, json: Json) =>
      Object.keys(json)
        .map((name) => `${part}.${name}`)
        .filter((name) => !this.read.has(name))
    return [...parts, ...fields("filter", this.filter), ...fields("page", this.page)].sort()
  }
}

/** A cluster's page: `rows` from `first` of `count`, counted to 10,000. */
export function pageAnswer(rows: readonly unknown[], first: number, count: number): EngineReply {
  const listed = rows.length > 0
  return {
    body: {
      items: rows,
      page: {
        totalItems: Math.min(count, COUNTED),
        hasMoreTotalItems: count > COUNTED,
        startCursor: listed ? String(first) : null,
        endCursor: listed ? String(first + rows.length) : null,
      },
    },
  }
}

/** The page a search asks for of `segments` in `order`, each row as `render` makes it. */
export function segmentPage<Row>(
  window: Window,
  segments: readonly Segment<Row>[],
  order: readonly SortKey[],
  render: (row: Row) => unknown,
): EngineReply {
  const rows = sortedPageOf(segments, order, window.first, window.limit)
  return pageAnswer(rows.map(render), window.first, total(segments))
}

/** The page a search asks for of a list the world holds whole. */
export const listPage = (window: Window, rows: readonly unknown[]): EngineReply =>
  pageAnswer(rows.slice(window.first, window.first + window.limit), window.first, rows.length)
