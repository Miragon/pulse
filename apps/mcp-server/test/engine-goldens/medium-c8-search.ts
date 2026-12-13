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
 * (request-counts-c8.golden.test.ts). What the route looked for, each filter field and each order
 * it answers, is marked too (`answerable`), and which of them the search sent (`asked`), so the
 * golden finds a field or an order the world answers that no counted call asks for; its `shape`
 * names the fields, their operators and the order together (medium-c8-shapes.ts). A page is a
 * cluster's: its rows, 10,000 at most by cursor, the total counted to 10,000 and
 * `hasMoreTotalItems` beyond, and cursors that are the rows' offsets. A write's body is read by its
 * parts (`part`, medium-c8-writes.ts), each part it did not read in `unread` too.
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

/** The largest page a search answers: the spec's maximum, past which Elasticsearch fails one. */
const MOST_A_PAGE = 10_000

/** An order as the golden names it: `sort startDate DESC, processInstanceKey ASC`. */
const orderName = (order: ReadonlyArray<readonly [string, "ASC" | "DESC"]>) =>
  `sort ${order.map((key) => key.join(" ")).join(", ")}`

export class SearchBody {
  private readonly read = new Set<string>()
  /** Each filter field the route looked for and each order it takes. */
  private readonly looked = new Set<string>()

  constructor(private readonly body: Json) {}

  private get filter(): Json {
    return isRecord(this.body.filter) ? this.body.filter : {}
  }

  private get page(): Json {
    return isRecord(this.body.page) ? this.body.page : {}
  }

  /** A field's values by `$eq`, `$in` or the value itself; undefined where it names none. */
  values(name: string): string[] | undefined {
    this.looked.add(`filter.${name}`)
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

  /**
   * A field that names one value of `among`, the values the world tells apart (a tenant each): each
   * answerable as `filter.<name> <value>`, the one the search names asked.
   */
  oneOf(name: string, among: readonly string[]): string | undefined {
    const value = this.value(name)
    for (const each of among) this.looked.add(`filter.${name} ${each}`)
    if (value !== undefined) this.read.add(`filter.${name} ${value}`)
    return value
  }

  /**
   * The operators a filter field names (`$in`), none for a plain value, undefined where the filter
   * names no such field: what a cluster parses before it reads, so nothing is marked.
   */
  operators(name: string): string[] | undefined {
    const condition = this.filter[name]
    if (condition === undefined) return undefined
    return isRecord(condition) ? Object.keys(condition) : []
  }

  /** A field that is true or false. */
  flag(name: string): boolean | undefined {
    this.looked.add(`filter.${name}`)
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
    this.looked.add(`filter.${name}`)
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

  /** A field's one condition by `operator` (`$neq`, `$lte`): its operand; undefined for another. */
  operand(name: string, operator: string): unknown {
    this.looked.add(`filter.${name}`)
    const condition = this.filter[name]
    if (!isRecord(condition) || Object.keys(condition).join() !== operator) return undefined
    this.read.add(`filter.${name}`)
    return condition[operator]
  }

  /** A field's `$exists`: whether it holds a value. */
  exists(name: string): boolean | undefined {
    this.looked.add(`filter.${name}`)
    const condition = this.filter[name]
    if (!isRecord(condition) || typeof condition.$exists !== "boolean") return undefined
    if (Object.keys(condition).length === 1) this.read.add(`filter.${name}`)
    return condition.$exists
  }

  /**
   * The conditions of a filter by variables, each one of `among` (the variables the world tells
   * apart) and `$eq` a JSON text, as a cluster compares a variable's value; undefined where it
   * names none, another variable or another operator.
   */
  variableValues(among: readonly string[]): ReadonlyArray<readonly [string, string]> | undefined {
    this.looked.add("filter.variables")
    const conditions = this.filter.variables
    if (!Array.isArray(conditions) || conditions.length === 0) return undefined
    const named = conditions.map((condition: unknown) => {
      if (!isRecord(condition) || Object.keys(condition).length !== 2) return undefined
      const { name, value } = condition
      const json = isRecord(value) && Object.keys(value).length === 1 ? value.$eq : undefined
      return typeof name === "string" && among.includes(name) && typeof json === "string"
        ? ([name, json] as const)
        : undefined
    })
    if (named.some((each) => each === undefined)) return undefined
    this.read.add("filter.variables")
    return named.filter((each) => each !== undefined)
  }

  /**
   * The search's shape: each filter field by its name and the operators it names (`$in`), sorted,
   * then its order, as `processDefinitionId $in; sort version DESC`; `no filter` for none. A fixed
   * read of c8-core's client sends one shape each (medium-c8-shapes.ts).
   */
  shape(): string {
    const fields = Object.entries(this.filter)
      .map(([name, condition]) =>
        isRecord(condition) ? [name, ...Object.keys(condition).sort()].join(" ") : name,
      )
      .sort()
    const sort = Array.isArray(this.body.sort) ? (this.body.sort as unknown[]) : []
    const order = sort.map((key) =>
      isRecord(key) ? `${String(key.field)} ${String(key.order)}` : "",
    )
    const filter = fields.length === 0 ? "no filter" : fields.join(", ")
    return order.length === 0 ? filter : `${filter}; sort ${order.join(", ")}`
  }

  /** Which of `orders` the search sorts by, as its fields and directions; -1 for none of them. */
  sortedBy(...orders: ReadonlyArray<ReadonlyArray<readonly [string, "ASC" | "DESC"]>>): number {
    const asked = JSON.stringify(this.body.sort ?? [])
    const at = orders.findIndex(
      (order) =>
        JSON.stringify(order.map(([field, direction]) => ({ field, order: direction }))) === asked,
    )
    for (const order of orders) this.looked.add(orderName(order))
    if (at >= 0) this.read.add("sort").add(orderName(orders[at]))
    return at
  }

  /** A part of a write's body, read whole (`changeset`, `operationReference`). */
  part(name: string): unknown {
    this.read.add(name)
    return this.body[name]
  }

  /** A page by cursor: its limit, up to 10,000, and where the cursor of the page before it ended. */
  cursor(): Window {
    const { limit = DEFAULT_LIMIT, after } = this.page
    this.read.add("page.after")
    if (Number(limit) <= MOST_A_PAGE) this.read.add("page.limit")
    return { first: after === undefined ? 0 : Number(after), limit: Number(limit) }
  }

  /** A page by offset, as the statistics take one. */
  offset(): Window {
    this.read.add("page.limit").add("page.from")
    const { limit = DEFAULT_LIMIT, from = 0 } = this.page
    return { first: Number(from), limit: Number(limit) }
  }

  /** Each filter field the route looked for and each order it takes, sorted. */
  answerable(): string[] {
    return [...this.looked].sort()
  }

  /** Those of them the search sent and the route read: its fields, and its order where it took it. */
  asked(): string[] {
    return this.answerable().filter((name) => this.read.has(name))
  }

  /** What the route did not read: a field of the filter or the page, a sort, any other part. */
  unread(): string[] {
    const parts = Object.keys(this.body).filter(
      (part) => part !== "filter" && part !== "page" && !this.read.has(part),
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

/** A list whose rows are made on demand: its length and its row `j`. */
export interface Rows {
  readonly count: number
  row(j: number): unknown
}

/** The page a search asks for of a list made on demand, only its rows made. */
export function rowsPage(window: Window, rows: Rows): EngineReply {
  const length = Math.max(0, Math.min(window.limit, rows.count - window.first))
  const page = Array.from({ length }, (_, k) => rows.row(window.first + k))
  return pageAnswer(page, window.first, rows.count)
}
