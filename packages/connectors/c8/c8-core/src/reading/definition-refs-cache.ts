import type { DefinitionRef } from "@miragon/pulse-engine-core"
import {
  DefinitionLookup,
  type SoughtVersions,
  type VersionAsked,
} from "../mapping/definition-lookup.js"
import { DefinitionRefs } from "../mapping/definition-refs.js"
import { VersionWalk } from "../mapping/version-walk.js"
import type { CamundaClient, DefinitionView } from "../rest/index.js"
import { FewAtOnce } from "./few-at-once.js"

type Named = Promise<DefinitionRef | undefined>

export class DefinitionRefsCache {
  private readonly known = new Map<string, Named>()

  constructor(private readonly client: CamundaClient) {}

  of(definitionKey: string): Named {
    return this.known.get(definitionKey) ?? this.keep(definitionKey, this.read(definitionKey))
  }

  async ofEach(
    asked: readonly VersionAsked[],
  ): Promise<ReadonlyMap<string, DefinitionRef | undefined>> {
    const lookup = DefinitionLookup.of(asked, (key) => this.known.has(key), FewAtOnce.READS)
    for (const sought of lookup.searched) {
      this.search(sought)
    }
    return new Map(
      await Promise.all(lookup.keys.map(async (key) => [key, await this.of(key)] as const)),
    )
  }

  private search(sought: SoughtVersions): void {
    const found = this.versionsOf(sought)
    for (const key of sought.keys) {
      this.known.set(key, this.forgottenUnlessNamed(key, DefinitionRefsCache.refOf(found, key)))
    }
  }

  private async versionsOf(sought: SoughtVersions): Promise<ReadonlyMap<string, DefinitionView>> {
    const walk = new VersionWalk(sought.keys)
    const rows = await this.client.versionsAmong(sought.processes, (page) =>
      walk.enough(page.map(({ key }) => key)),
    )
    const found = new Map(rows.items.map((view) => [view.key, view]))
    for (const view of found.values()) {
      this.remember(view)
    }
    const unlisted = sought.keys.filter((key) => !found.has(key))
    const looked = await FewAtOnce.map(unlisted, (key) => this.client.definition(key))
    unlisted.forEach((key, index) => {
      const view = looked[index]
      if (view !== undefined) {
        found.set(key, view)
      }
    })
    return found
  }

  private remember(view: DefinitionView): void {
    if (!this.known.has(view.key)) {
      this.known.set(view.key, Promise.resolve(DefinitionRefs.of(view)))
    }
  }

  private keep(key: string, read: Named): Named {
    const kept = this.forgottenUnlessNamed(key, read)
    this.known.set(key, kept)
    return kept
  }

  private async forgottenUnlessNamed(key: string, read: Named): Named {
    try {
      const definition = await read
      if (definition === undefined) {
        this.known.delete(key)
      }
      return definition
    } catch (error: unknown) {
      this.known.delete(key)
      throw error
    }
  }

  private async read(key: string): Named {
    const definition = await this.client.definition(key)
    return definition === undefined ? undefined : DefinitionRefs.of(definition)
  }

  private static async refOf(
    found: Promise<ReadonlyMap<string, DefinitionView>>,
    key: string,
  ): Named {
    const view = (await found).get(key)
    return view === undefined ? undefined : DefinitionRefs.of(view)
  }
}
