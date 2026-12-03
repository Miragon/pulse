import { MOST_KEYS } from "../rest/index.js"

export interface VersionAsked {
  readonly key: string
  readonly bpmnProcessId: string
}

export interface SoughtVersions {
  readonly processes: readonly string[]
  readonly keys: readonly string[]
}

export interface DefinitionLookupPlan {
  readonly keys: readonly string[]
  readonly searched: readonly SoughtVersions[]
}

export class DefinitionLookup {
  static of(
    asked: readonly VersionAsked[],
    known: (key: string) => boolean,
    mostByKey: number,
  ): DefinitionLookupPlan {
    const processOf = new Map(asked.map(({ key, bpmnProcessId }) => [key, bpmnProcessId]))
    const fresh = [...processOf].filter(([key]) => !known(key))
    const keys = [...processOf.keys()]
    if (fresh.length <= mostByKey) {
      return { keys, searched: [] }
    }
    const processes = [...new Set(fresh.map(([, process]) => process))]
    return {
      keys,
      searched: DefinitionLookup.chunksOf(processes).map((chunk) => {
        const among = new Set(chunk)
        return {
          processes: chunk,
          keys: fresh.filter(([, process]) => among.has(process)).map(([key]) => key),
        }
      }),
    }
  }

  private static chunksOf(processes: readonly string[]): string[][] {
    return Array.from({ length: Math.ceil(processes.length / MOST_KEYS) }, (_, index) =>
      processes.slice(index * MOST_KEYS, (index + 1) * MOST_KEYS),
    )
  }
}
