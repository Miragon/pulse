import { Tenants } from "../mapping/tenants.js"
import type { CamundaClient, DefinitionView } from "../rest/index.js"

const DELETED = "DELETED"

export class KeptVersions {
  constructor(private readonly client: CamundaClient) {}

  static processOf(bpmnProcessId: string, tenantId: string | undefined): string {
    return JSON.stringify([bpmnProcessId, Tenants.of(tenantId)])
  }

  static kept(definition: DefinitionView): boolean {
    return definition.state !== DELETED
  }

  static newestKept(versions: readonly DefinitionView[]): DefinitionView[] {
    return [...KeptVersions.byProcess(versions).values()].flatMap((rows) => {
      const newest = KeptVersions.newest(rows)
      return newest === undefined ? [] : [newest]
    })
  }

  async newestOf(latest: readonly DefinitionView[]): Promise<DefinitionView[]> {
    const processes = KeptVersions.byProcess(latest)
    const retired = [...processes.values()].filter(
      (rows) => KeptVersions.newest(rows) === undefined,
    )
    const versions = KeptVersions.byProcess(
      await this.client.versionsOfEach([
        ...new Set(retired.flat().map((row) => row.bpmnProcessId)),
      ]),
    )
    return [...processes].flatMap(([process, rows]) => {
      const newest = KeptVersions.newest(rows) ?? KeptVersions.newest(versions.get(process) ?? [])
      return newest === undefined ? [] : [newest]
    })
  }

  private static byProcess(definitions: readonly DefinitionView[]): Map<string, DefinitionView[]> {
    const processes = new Map<string, DefinitionView[]>()
    for (const definition of definitions) {
      const process = KeptVersions.processOf(definition.bpmnProcessId, definition.tenantId)
      const known = processes.get(process)
      if (known === undefined) {
        processes.set(process, [definition])
      } else {
        known.push(definition)
      }
    }
    return processes
  }

  private static newest(definitions: readonly DefinitionView[]): DefinitionView | undefined {
    return definitions
      .filter((definition) => KeptVersions.kept(definition))
      .toSorted((left, right) => right.version - left.version)[0]
  }
}
