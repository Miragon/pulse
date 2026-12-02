import { MOST_PAGES } from "../rest/index.js"
import { Keys } from "./keys.js"

export class ScopeWalk {
  static sought(keys: readonly string[], oldestRead: string): string[] {
    const older = [...new Set(keys)].filter((key) => Keys.below(key, oldestRead))
    return older.length > MOST_PAGES ? older : []
  }
}
