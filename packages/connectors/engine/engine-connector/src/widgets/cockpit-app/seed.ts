import type { CockpitView } from "../../view-models.js"
import { type CockpitScope, viewKey } from "../nav-core.js"

/** What tells whether a state still shows the start view the boot seeded with the tool's data. */
interface Seeded {
  readonly scope: CockpitScope
  readonly stack: readonly CockpitView[]
  readonly seededKey: string | null
}

/**
 * The seed a trail the page's history kept takes over (`restore`): the one the state before it
 * held, where the trail ends at that seeded view in the same scope (a page's start at an entry
 * the cockpit left, Back from a screen of the page's: the view tool's data is that view's, so the
 * page reads nothing twice), else none, so a later visit reads live.
 */
export function seedOfRestore(before: Seeded, restored: Omit<Seeded, "seededKey">): string | null {
  const { seededKey } = before
  const top = restored.stack.at(-1)
  if (seededKey === null || top === undefined || viewKey(top) !== seededKey) return null
  return JSON.stringify(restored.scope) === JSON.stringify(before.scope) ? seededKey : null
}
