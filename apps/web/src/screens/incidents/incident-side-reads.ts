import type { OutsideAnyProcessData } from "@miragon/pulse-blocks"
import type { CauseListsGroupData } from "@miragon/pulse-screens"
import { readBpmnNames } from "@miragon/pulse-ui/bpmn"
import { useToolQueries } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_SCREEN_FEED,
  engineScreenKey,
  type EngineScreenFeed,
} from "../engine/engine-feed.js"
import {
  ENGINE_VERDICT_FEED,
  engineVerdictKey,
  type EngineVerdictFeed,
  outsideOf,
} from "../engine/verdict-feed.js"
import { BPMN_XML_FEED, diagramKey } from "../instance/instance-feed.js"
import { READ_AGAIN_AFTER_MS } from "../read-on-return.js"
import type { EngineCauses } from "./incident-reads.js"

/** An engine's open root incidents outside any process, as its verdict judged them. */
export interface EngineOutside {
  readonly engine: string
  readonly outside: OutsideAnyProcessData | undefined
}

/**
 * Each engine's root incidents outside any process (a batch's or the history cleanup's failed job,
 * Camunda 7's), which the cause list passes over and names as unread (`outsideAnyProcess`): read
 * from the engine's verdict feed (the start page's and the engine screen's read and cache key)
 * once the engine's causes answered so, never beside its read, so an engine that hangs holds one
 * connection; never summed into a process.
 */
export function useOutsideReads(reads: readonly EngineCauses[]) {
  const judged = reads
    .filter(({ list }) => list?.unread?.includes("outsideAnyProcess") === true)
    .map(({ engine }) => engine)
  const queries = useToolQueries<EngineVerdictFeed>(
    judged.map((engine) => ({
      key: engineVerdictKey(engine),
      tool: ENGINE_VERDICT_FEED,
      args: { engine },
    })),
    { staleTime: READ_AGAIN_AFTER_MS },
  )
  const outside = judged.map((engine, index): EngineOutside => ({
    engine,
    outside: outsideOf(queries[index], true),
  }))
  const refetch = () => {
    for (const query of queries) void query.refetch()
  }
  return { outside, refetch, returned: queries }
}

/**
 * The web app of the engine the view is narrowed to (`scope`, 2.9): its Cockpit or Operate, where
 * the profile or the provider knows its address, from the engine screen's feed under its cache key
 * (the read the engine's screen and the start page share), read once the engine's causes answered,
 * never beside its read, and kept while the page holds it, since an engine's address does not
 * change; none across engines, before that answer and where the read fails, as every screen's bar.
 */
export function useEngineWebApp(reads: readonly EngineCauses[], scope: string | undefined) {
  const answered = reads.find(({ engine, list }) => engine === scope && list !== undefined)
  const queries = useToolQueries<EngineScreenFeed>(
    answered === undefined
      ? []
      : [
          {
            key: engineScreenKey(answered.engine),
            tool: ENGINE_SCREEN_FEED,
            args: { engine: answered.engine },
          },
        ],
    { staleTime: Infinity },
  )
  return queries.at(0)?.data?.webApp ?? null
}

/** What the page reads of a version's diagram: its XML, null where the engine has none. */
interface DiagramFeed {
  readonly bpmnXml: string | null
}

/** A version on an engine, as the names key it. */
const versionKey = (engine: string, definitionId: string) => JSON.stringify([engine, definitionId])

/**
 * The element names of each diagram answer the page holds, by the answer itself, so its XML is
 * read for names once and not at every render, and goes with the answer.
 */
const NAMED = new WeakMap<DiagramFeed, Readonly<Record<string, string>>>()

/** The element names of a diagram's answer that holds its XML: read once per answer. */
function elementsOf(answer: DiagramFeed & { readonly bpmnXml: string }) {
  const known = NAMED.get(answer)
  if (known !== undefined) return known
  const { elements } = readBpmnNames(answer.bpmnXml)
  NAMED.set(answer, elements)
  return elements
}

/** Whether a diagram's answer holds its XML: none where the engine has no diagram or none read. */
const holdsXml = (answer: DiagramFeed | undefined): answer is DiagramFeed & { bpmnXml: string } =>
  typeof answer?.bpmnXml === "string"

/**
 * The element names of the causes shown (2.9): one diagram per distinct newest version among
 * them, through the one reader (`readBpmnNames`) over `engine_bpmn_xml_data`, the read every
 * screen's diagram makes under the same cache key, fresh for as long as the page holds it, since a
 * version's XML never changes; each XML read for names once. Until a name arrives, and where its
 * read fails or the diagram names none, a cause's element shows by its id (`undefined`).
 */
export function useElementNames(
  causes: readonly CauseListsGroupData[],
): (cause: CauseListsGroupData) => string | undefined {
  const versions = [
    ...new Map(
      causes.map(({ newest: { engine, definitionId } }) => [
        versionKey(engine, definitionId),
        { engine, definitionId },
      ]),
    ).values(),
  ]
  const queries = useToolQueries<DiagramFeed>(
    versions.map(({ engine, definitionId }) => ({
      key: diagramKey(engine, definitionId),
      tool: BPMN_XML_FEED,
      args: { engine, processDefinitionId: definitionId },
    })),
    { staleTime: Infinity },
  )
  const named = new Map(
    versions.flatMap(({ engine, definitionId }, index) => {
      const answer = queries[index].data
      return holdsXml(answer)
        ? [[versionKey(engine, definitionId), elementsOf(answer)] as const]
        : []
    }),
  )
  return ({ newest: { engine, definitionId }, elementId }) => {
    const elements = named.get(versionKey(engine, definitionId))
    return elements !== undefined && Object.hasOwn(elements, elementId)
      ? elements[elementId]
      : undefined
  }
}
