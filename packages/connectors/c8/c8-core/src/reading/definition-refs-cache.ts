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
import { OneCallClient } from "./one-call-client.js"
import { SharedReads } from "./shared-reads.js"

type Named = Promise<DefinitionRef | undefined>

interface Waited {
  readonly key: string
  readonly ref: DefinitionRef | undefined
  readonly failed: boolean
}

export class DefinitionRefsCache {
  constructor(
    private readonly client: CamundaClient,
    private readonly shared = new SharedReads(),
    private readonly part: object = {},
  ) {}

  of(definitionKey: string): Named {
    return this.shared.read(
      definitionKey,
      () => this.read(definitionKey),
      this.part,
      (definition) => DefinitionRefsCache.named(definition),
    )
  }

  async ofEach(
    asked: readonly VersionAsked[],
  ): Promise<ReadonlyMap<string, DefinitionRef | undefined>> {
    const read = this.versionsReadOf(asked)
    if (read.length > 0) {
      await this.rememberAll(read)
    }
    const lookup = DefinitionLookup.of(asked, (key) => this.shared.has(key), FewAtOnce.READS)
    for (const sought of lookup.searched) {
      this.search(sought)
    }
    const waited = await Promise.all(lookup.keys.map((key) => this.waitedOn(key)))
    const failed = new Set(waited.filter(({ failed }) => failed).map(({ key }) => key))
    const again =
      failed.size === 0 ? undefined : await this.ofEach(asked.filter(({ key }) => failed.has(key)))
    return new Map(waited.map(({ key, ref }) => [key, failed.has(key) ? again?.get(key) : ref]))
  }

  private async waitedOn(key: string): Promise<Waited> {
    const others = this.shared.othersOf<DefinitionRef | undefined>(key, this.part)
    if (others === undefined) {
      return { key, ref: await this.of(key), failed: false }
    }
    return others.then(
      (ref) => ({ key, ref, failed: false }),
      () => ({ key, ref: undefined, failed: true }),
    )
  }

  private search(sought: SoughtVersions): void {
    const found = this.versionsOf(sought)
    for (const key of sought.keys) {
      this.shared.share(key, DefinitionRefsCache.refOf(found, key), this.part, (definition) =>
        DefinitionRefsCache.named(definition),
      )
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

  private versionsReadOf(asked: readonly VersionAsked[]): Promise<readonly DefinitionView[]>[] {
    const { client } = this
    if (!(client instanceof OneCallClient)) {
      return []
    }
    const processes = new Set(
      asked.filter(({ key }) => !this.shared.has(key)).map(({ bpmnProcessId }) => bpmnProcessId),
    )
    return [...processes].flatMap((process) => client.versionsRead(process) ?? [])
  }

  private async rememberAll(read: readonly Promise<readonly DefinitionView[]>[]): Promise<void> {
    for (const versions of await Promise.allSettled(read)) {
      if (versions.status === "fulfilled") {
        for (const view of versions.value) {
          this.remember(view)
        }
      }
    }
  }

  private remember(view: DefinitionView): void {
    if (!this.shared.has(view.key)) {
      this.shared.share(view.key, Promise.resolve(DefinitionRefs.of(view)), this.part)
    }
  }

  private async read(key: string): Named {
    const definition = await this.client.definition(key)
    return definition === undefined ? undefined : DefinitionRefs.of(definition)
  }

  private static named(definition: DefinitionRef | undefined): boolean {
    return definition !== undefined
  }

  private static async refOf(
    found: Promise<ReadonlyMap<string, DefinitionView>>,
    key: string,
  ): Named {
    const view = (await found).get(key)
    return view === undefined ? undefined : DefinitionRefs.of(view)
  }
}
