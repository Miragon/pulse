import type { ListFooterMessages } from "@miragon/pulse-ui"

/** The kit's lower-bound mark: "≥" and a no-break space, as `formatCount` writes it. */
const AT_LEAST = `≥${String.fromCharCode(0xa0)}`

/**
 * A list footer's "Showing X of Y" where Y is a lower bound (a Camunda 8 cluster stopped counting),
 * in the kit's own words: "Showing 10 of ≥ 10,000 incidents", "Showing 50 of ≥ 10,000 instances".
 */
export function atLeastShowing(
  showing: ListFooterMessages["showing"],
): ListFooterMessages["showing"] {
  return ({ total, ...rest }) => showing({ ...rest, total: `${AT_LEAST}${total}` })
}
