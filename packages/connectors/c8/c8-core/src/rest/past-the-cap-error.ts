import type { Rows } from "./views.js"

export const MOST_ROWS = 10_000

export class PastTheCapError extends Error {
  override readonly name = "PastTheCapError"

  static whole<Item>(rows: Rows<Item>, what: string): readonly Item[] {
    if (rows.cut) {
      throw new PastTheCapError(
        `The cluster holds more than ${MOST_ROWS.toLocaleString("en-US")} ${what}, more than Pulse reads at once.`,
      )
    }
    return rows.items
  }
}
