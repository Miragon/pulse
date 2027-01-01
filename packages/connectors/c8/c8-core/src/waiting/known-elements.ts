import {
  type BpmnProcessId,
  type CallingVersion,
  type DefinitionRef,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { BpmnText } from "../mapping/bpmn-text.js"

export type ReadsDiagrams = Pick<ProcessRuntime, "getDiagramXml" | "getCalledProcesses">

export interface ElementsOfTheProcesses {
  readonly bpmnProcessIds: readonly BpmnProcessId[]
  readonly elementIds: ReadonlySet<string>
}

interface ReadVersion {
  readonly elementIds: readonly string[]
  readonly called: readonly DefinitionRef[]
}

const MOST_PROCESSES = 10

export class KnownElements {
  static async of(
    runtime: ReadsDiagrams,
    definitions: readonly DefinitionRef[],
  ): Promise<ElementsOfTheProcesses | undefined> {
    try {
      return await KnownElements.from(runtime, definitions)
    } catch (error: unknown) {
      if (error instanceof RuntimeError) {
        return undefined
      }
      throw error
    }
  }

  private static async from(
    runtime: ReadsDiagrams,
    definitions: readonly DefinitionRef[],
  ): Promise<ElementsOfTheProcesses | undefined> {
    const versions = new Map(definitions.map((definition) => [definition.id, definition]))
    const elementIds = new Set<string>()
    for (const version of versions.values()) {
      const read =
        versions.size > MOST_PROCESSES ? undefined : await KnownElements.version(runtime, version)
      if (read === undefined) {
        return undefined
      }
      read.elementIds.forEach((id) => elementIds.add(id))
      read.called.forEach((called) => versions.set(called.id, called))
    }
    const processes = [...versions.values()].map(({ bpmnProcessId }) => bpmnProcessId)
    return { bpmnProcessIds: [...new Set(processes)], elementIds }
  }

  private static async version(
    runtime: ReadsDiagrams,
    version: CallingVersion,
  ): Promise<ReadVersion | undefined> {
    const xml = await runtime.getDiagramXml(version.id)
    if (xml === undefined) {
      return undefined
    }
    const called = await runtime.getCalledProcesses(version)
    const definitions = called.flatMap(({ definition }) =>
      definition === undefined ? [] : [definition],
    )
    return definitions.length < BpmnText.callActivities(xml).length
      ? undefined
      : { elementIds: [...BpmnText.tagsById(xml).keys()], called: definitions }
  }
}
