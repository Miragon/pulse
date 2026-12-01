/**
 * Which place each of a chart's references takes, so no two of their words clash and none stands
 * across the line of another the plot draws. A search over each one's places, best first, finds a
 * place for every one wherever such a choice exists within its budget: the most constrained first
 * (the fewest places left), a place that leaves another none never taken, and on to the next place
 * where a later one finds none. Where no such choice exists, it leaves out as few as it can, the
 * latest lists first: one left out draws no line, so it bars none of the others' places. The result
 * follows the places, never the order a page lists its references in. Where the budget runs out
 * first, the most constrained takes its best place left, then the next, each barred by every
 * other's line, and one left none goes without. Pure and generic, so it is tested on its own.
 */

/**
 * The most checks one layout makes before it settles for one place after another: ample for a
 * few references on a wide plot, and a fraction of a millisecond, so a keyboard step on a plot of
 * a year's days still lays out at once.
 */
export const SEARCH_BUDGET = 20_000

/** What a choice keeps to, and how many checks it may make. */
interface Rules<T> {
  /** Whether two places, of two lists, clash. */
  clash: (a: T, b: T) => boolean
  /** The lists that rule `place` out while they place anything (words across their line). */
  barredBy?: (place: T) => readonly number[]
  budget?: number
}

type Search<T> = Required<Rules<T>>

/** A list still to place: where it stands among the lists, and the places it has left. */
interface Open<T> {
  at: number
  places: readonly T[]
}

/** The open list with the fewest places left, the first of those in `open`'s order. */
const tightest = <T>(open: readonly Open<T>[]): Open<T> | undefined =>
  open.reduce<Open<T> | undefined>(
    (best, list) => (best === undefined || list.places.length < best.places.length ? list : best),
    undefined,
  )

/** The places of `rest` that do not clash with `place`; `undefined` where one is left none. */
function narrowed<T>(rest: readonly Open<T>[], place: T, search: Search<T>): Open<T>[] | undefined {
  const next: Open<T>[] = []
  for (const list of rest) {
    search.budget -= list.places.length
    const places = list.places.filter((other) => !search.clash(place, other))
    if (places.length === 0) return undefined
    next.push({ at: list.at, places })
  }
  return next
}

/** A place for each open list, no two clashing; `undefined` where the search finds none. */
function every<T>(open: readonly Open<T>[], search: Search<T>): Map<number, T> | undefined {
  const pick = tightest(open)
  if (pick === undefined) return new Map()
  const rest = open.filter((list) => list !== pick)
  for (const place of pick.places) {
    const next = narrowed(rest, place, search)
    if (search.budget < 0) return undefined
    const found = next && every(next, search)
    if (found) return found.set(pick.at, place)
  }
  return undefined
}

/**
 * Each of the lists `kept` with the places none of them bars, a list left none dropped; `whole`
 * stops at the first such list, where a choice for every one of them cannot be.
 */
function keptOf<T>(kept: readonly Open<T>[], search: Search<T>, whole: boolean): Open<T>[] {
  const ats = new Set(kept.map((list) => list.at))
  const open: Open<T>[] = []
  for (const { at, places } of kept) {
    search.budget -= places.length
    const left = places.filter((place) => !search.barredBy(place).some((by) => ats.has(by)))
    if (left.length > 0) open.push({ at, places: left })
    else if (whole) return open
  }
  return open
}

/**
 * A place for each of `lists` but `out` of them, those left out taken from `spare` in its order:
 * the first such choice the search finds, else `undefined`.
 */
function allBut<T>(
  { lists, spare, out }: { lists: readonly Open<T>[]; spare: readonly Open<T>[]; out: number },
  search: Search<T>,
): Map<number, T> | undefined {
  if (out === 0) {
    const open = keptOf(lists, search, true)
    return open.length === lists.length && search.budget >= 0 ? every(open, search) : undefined
  }
  for (const [k, left] of spare.entries()) {
    const rest = { lists: lists.filter((list) => list !== left), spare: spare.slice(k + 1) }
    const found = search.budget < 0 ? undefined : allBut({ ...rest, out: out - 1 }, search)
    if (found) return found
  }
  return undefined
}

/** One after another, the most constrained takes its best place left; one left none goes without. */
function oneByOne<T>(
  open: readonly Open<T>[],
  clash: (a: T, b: T) => boolean,
  chosen: Map<number, T>,
): Map<number, T> {
  const pick = tightest(open)
  const place = pick?.places[0]
  if (pick === undefined || place === undefined) return chosen
  const next = open
    .filter((list) => list !== pick)
    .map((list) => ({ at: list.at, places: list.places.filter((other) => !clash(place, other)) }))
    .filter((list) => list.places.length > 0)
  return oneByOne(next, clash, chosen.set(pick.at, place))
}

/**
 * One of each list's places (best first), no two clashing and none barred by a list that places
 * anything, or `undefined` for one that gets none: every list where the search finds a way, else
 * all but as few as it finds, the latest left out first. Where lists tie on how many places they
 * have left, the earlier goes first.
 */
export function choosePlaces<T>(
  places: readonly (readonly T[])[],
  rules: Rules<T>,
): (T | undefined)[] {
  const search = { barredBy: () => [], budget: SEARCH_BUDGET, ...rules }
  const lists = places.flatMap((list, at) => (list.length > 0 ? [{ at, places: list }] : []))
  const spare = [...lists].reverse()
  for (let out = 0; out < lists.length && search.budget >= 0; out += 1) {
    const found = allBut({ lists, spare, out }, search)
    if (found) return places.map((_, at) => found.get(at))
  }
  const chosen = oneByOne(keptOf(lists, search, false), search.clash, new Map())
  return places.map((_, at) => chosen.get(at))
}
