import type { DefinitionId } from "@miragon/pulse-engine-core"
import { Keys } from "../mapping/keys.js"
import type { CamundaClient } from "../rest/index.js"
import { SharedReads } from "./shared-reads.js"

export class Diagrams {
  constructor(
    private readonly client: CamundaClient,
    private readonly shared: SharedReads = new SharedReads(),
    private readonly part: object = {},
  ) {}

  xml(definitionId: DefinitionId | string): Promise<string | undefined> {
    if (!Keys.isKey(definitionId)) {
      return Promise.resolve(undefined)
    }
    return this.shared.read(
      definitionId,
      () => this.client.diagramXml(definitionId),
      this.part,
      (xml) => xml !== undefined,
    )
  }
}
