import type { DefinitionId } from "@miragon/pulse-engine-core"
import { Keys } from "../mapping/keys.js"
import type { CamundaClient } from "../rest/index.js"

export class Diagrams {
  private readonly known = new Map<string, Promise<string | undefined>>()

  constructor(private readonly client: CamundaClient) {}

  xml(definitionId: DefinitionId | string): Promise<string | undefined> {
    if (!Keys.isKey(definitionId)) {
      return Promise.resolve(undefined)
    }
    const known = this.known.get(definitionId)
    if (known !== undefined) {
      return known
    }
    const read = this.read(definitionId)
    this.known.set(definitionId, read)
    return read
  }

  private async read(definitionId: string): Promise<string | undefined> {
    try {
      const xml = await this.client.diagramXml(definitionId)
      if (xml === undefined) {
        this.known.delete(definitionId)
      }
      return xml
    } catch (error: unknown) {
      this.known.delete(definitionId)
      throw error
    }
  }
}
