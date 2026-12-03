/**
 * The read the cockpit's instance and its history share on a Camunda 8 cluster (#767, slice C5;
 * owner decision Q4 a): the web app's instance screen (`buildInstanceScreenData`, the shared
 * screens' `InstanceScreen` over the cluster's instance detail, serialized by `ScreenJson`), the
 * JSON the web app and the editors read from the same answers (D2), and the names its diagram gives
 * the elements the screen names by id alone (an incident's, a call activity's), read through the one
 * XML cache the screen read it through, so no second request is sent for it. An instance the
 * cluster does not know, running or ended, fails with the screen's refusal (`UNKNOWN_INSTANCE`); a
 * version whose diagram the cluster no longer answers leaves the names unread (`unread`
 * `diagram`), never a guess.
 */

import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type { InstanceScreenData } from "@miragon/pulse-screens"
import { readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { buildInstanceScreenData } from "../screens/instance-screen-data.js"
import { enrichment, type Missed } from "./enrichment.js"

/** An element's name by its id in the instance's diagram; empty where it was not read. */
export type ElementNames = Readonly<Record<string, string>>

/** The instance screen of a cluster's instance and its diagram's element names. */
export interface ClusterInstanceRead {
  readonly screen: InstanceScreenData
  readonly names: ElementNames
}

/** Whether the screen read its version's diagram. */
export const diagramRead = (screen: InstanceScreenData) => !screen.unread.includes("diagram")

/** The element names of the screen's diagram: none where the screen did not read it. */
async function namesOf(
  engine: ResolvedContractEngine,
  screen: InstanceScreenData,
): Promise<ElementNames> {
  if (!diagramRead(screen)) return {}
  const missed: Missed = { part: false }
  const xml = await enrichment(diagramXmlOf(engine, screen.instance.definition.id), missed)
  return xml === null ? {} : readBpmnNames(xml).elements
}

/**
 * The instance `processInstanceId` on the cluster `engine`, read at `now` through the call's
 * `runtime` where it names one.
 */
export async function readClusterInstance(
  engine: ResolvedContractEngine,
  processInstanceId: string,
  now: () => Date,
  runtime?: ProcessRuntime,
): Promise<ClusterInstanceRead> {
  const screen = await buildInstanceScreenData(engine, processInstanceId, now, runtime)
  return { screen, names: await namesOf(engine, screen) }
}

/**
 * The elements of the instance where an incident lies, once each: its own root incidents' and, for
 * one in an instance it called, the call activity the screen marks for it, as Camunda 7 marks its
 * copy there.
 */
export function incidentElements(screen: InstanceScreenData): string[] {
  return [
    ...new Set([
      ...screen.incidents.flatMap(({ elementId, liesIn }) => (liesIn === null ? [elementId] : [])),
      ...screen.markers
        .filter(({ kind }) => kind === "incidentInCalledInstance")
        .map(({ elementId }) => elementId),
    ]),
  ]
}

/**
 * The elements where the instance itself runs now, once each: its path's active steps, the call
 * activity among them where an instance it called runs, as Camunda 7's activity instances are.
 */
export function activeElements(screen: InstanceScreenData): string[] {
  return [
    ...new Set(
      screen.path.filter(({ state }) => state === "active").map(({ elementId }) => elementId),
    ),
  ]
}

/** The name `names` give `elementId`; null without one. */
export function nameIn(names: ElementNames, elementId: string): string | null {
  return Object.hasOwn(names, elementId) ? (names[elementId] ?? null) : null
}
