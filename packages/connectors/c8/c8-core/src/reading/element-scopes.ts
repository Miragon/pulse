import { Keys } from "../mapping/keys.js"
import { ScopeWalk } from "../mapping/scope-walk.js"
import type { CamundaClient, ElementInstanceView } from "../rest/index.js"
import { FewAtOnce } from "./few-at-once.js"

const MOST_REMEMBERED = 10_000

interface Walked {
  readonly found: readonly ElementInstanceView[]
  readonly unread: readonly string[]
}

export class ElementScopes {
  private readonly known = new Map<string, ElementInstanceView>()

  constructor(private readonly client: CamundaClient) {}

  async of(
    instanceKey: string,
    keys: readonly string[],
    oldestRead: string | undefined,
  ): Promise<readonly ElementInstanceView[]> {
    const asked = [...new Set(keys)]
    const remembered = asked.flatMap((key) => this.known.get(key) ?? [])
    const sought = asked.filter((key) => !this.known.has(key))
    const older = new Set(oldestRead === undefined ? [] : ScopeWalk.sought(sought, oldestRead))
    const walked = await this.walk(instanceKey, [...older])
    const byKey = [...walked.unread, ...sought.filter((key) => !older.has(key))]
    const looked = await FewAtOnce.map(byKey, (key) => this.client.elementInstance(key))
    const found = [...walked.found, ...looked.flatMap((element) => element ?? [])]
    for (const element of found) {
      this.remember(element)
    }
    return [...remembered, ...found]
  }

  private async walk(instanceKey: string, keys: readonly string[]): Promise<Walked> {
    const last = Keys.greatest(keys)
    if (last === undefined) {
      return { found: [], unread: [] }
    }
    const rows = await this.client.elementsUpTo(instanceKey, last)
    const sought = new Set(keys)
    const reached = Keys.greatest(rows.items.map((element) => element.key))
    return {
      found: rows.items.filter((element) => sought.has(element.key)),
      unread: rows.cut ? Keys.above(keys, reached) : [],
    }
  }

  private remember(element: ElementInstanceView): void {
    if (this.known.size >= MOST_REMEMBERED) {
      this.known.clear()
    }
    this.known.set(element.key, element)
  }
}
