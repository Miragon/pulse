/**
 * A cause view's search by an id (`businessKeyLike` of `engine_cluster_detail_data`): the term as
 * the business key's LIKE reads it, over a row's instance or incident id, on either dialect.
 */

import { engineLike } from "@miragon/pulse-c7-core"

/**
 * The term as the business key's LIKE reads it (`engineLike`: a substring unless it holds a `%`,
 * each `%` any run of characters), case ignored, over an id. Read in one pass over the id, never as
 * a pattern that backtracks: the term is the viewer's, and a run of `%` before a letter no id holds
 * would cost a backtracking pattern minutes per id on the server's one event loop. A run of `%` is
 * one; the parts between them are found in order, the first at the id's start, the last at its end.
 * A term of `%` alone finds nothing by its id.
 */
export function idMatcher(term: string): (id: string) => boolean {
  const like = engineLike(term.trim().toLowerCase())
  const parts = like?.replace(/%+/g, "%").split("%") ?? []
  if (parts.every((part) => part === "")) return () => false
  return (id) => matchesLikeParts(id.toLowerCase(), parts)
}

/** Whether `id` is `parts` joined by runs of any characters (`engineLike` keeps a `%`, so 2 or more). */
function matchesLikeParts(id: string, parts: readonly string[]): boolean {
  const first = parts[0] ?? ""
  const last = parts[parts.length - 1] ?? ""
  const end = id.length - last.length
  if (end < first.length || !id.startsWith(first) || !id.endsWith(last)) return false
  let at = first.length
  for (const part of parts.slice(1, -1)) {
    const found = id.indexOf(part, at)
    if (found < 0 || found + part.length > end) return false
    at = found + part.length
  }
  return true
}
