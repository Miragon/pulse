import {
  DiagramDecorations,
  ScreenFormat,
  type ElementDecorationData,
  type ProcessScreenData,
} from "@miragon/pulse-screens"
import type { Count } from "@miragon/pulse-ui/format"
import type { PageReader } from "@miragon/pulse-widget-shell/widgets"
import type { ToolName } from "../page.config.ts"

/**
 * Every read of the process screen, the `camunda8` variant (VARIANT of src/page.config.ts), over
 * widget-shell's `PageReader`: two calls a load, the JSON form of the web app's process screen
 * (`engine_get_screen`, screen `process`) and the XML of the version it shows
 * (`engine_get_process_definition_xml`). The server builds the form with the web app's builder,
 * so every number on the page is the web app's process screen's for the same engine and process,
 * and serves it for an engine of every dialect: a Camunda 8 cluster's, a Camunda 7 engine's too.
 * Framework-free, so the recorder (`scripts/record.ts`) runs the very same reads. The reads name
 * no engine, so the server reads its default one; on a server with several and no default, a copy
 * names `engine` in each read's arguments.
 */

/** The reader of the page's calls: a call names only a tool of a variant. */
type Reader = PageReader<ToolName>

// The answers, the fields the page reads (the tool answers more), which a recording keeps and
// nothing else (src/data/recorded-reads.ts). `ProcessScreenData` of @miragon/pulse-screens is the
// whole form; test/process-screen.test.ts holds these types to it.

/**
 * A deployed version as the screen names it: its id is the one its diagram's XML is read by. The
 * process's name comes from the diagram (`bpmnProcessNameOf`), the one name reader.
 */
export interface VersionRef {
  /** The version's id; on Camunda 8 the process definition key. */
  id: string
  version: number
}

/** One version of the process: its running instances and those with an open incident now. */
export interface VersionRow {
  definition: VersionRef
  running: number
  withIncident: number
}

/**
 * What one element of the shown version holds now: the counts the diagram's badges show. A badge
 * `undivided` is one the engine did not split (a Camunda 8 container past the cluster's search
 * cap): its `incidents` are every incident there together, its own with those inside it and in
 * the instances it called, how they split is unknown (`incidentsInCalledInstances` null), its
 * `running` a lower bound, and `ownIncidentsAtLeast` the root incidents known to be raised in it.
 */
export interface ElementBadge {
  elementId: string
  running: number
  /** Open root incidents raised here; on an `undivided` badge every incident here together. */
  incidents: number
  /** Open incidents of the instances it called: copies, counted in the called process. */
  incidentsInCalledInstances: number | null
  undivided?: true
  ownIncidentsAtLeast?: number
}

/** That older versions still run while the newest is shown, with what they hold together. */
export interface OlderVersionsNotice {
  code: "olderVersionsRun"
  running: number
  withIncident: number
}

/** The process screen's form: one version shown, every version's counts. */
export interface ProcessScreen {
  engine: string
  /** When the server read the screen: a call inside its 30 s floor answers that read again. */
  asOf: string
  bpmnProcessId: string
  /** The version shown, the newest unless a version was asked for; null without one. */
  selected: VersionRef | null
  /** Every version, the newest first. */
  versions: readonly VersionRow[]
  /** The shown version's elements that hold anything, as its diagram's badges count them. */
  badges: readonly ElementBadge[]
  notices: readonly OlderVersionsNotice[]
  /** What the server could not read beside the versions: then the badges are none, not 0. */
  unread: ProcessScreenData["unread"]
}

/** `engine_get_screen`'s answer: which screen, the form's version and the form. */
export interface ScreenAnswer {
  screen: "process"
  formatVersion: number
  data: ProcessScreen
}

/** `engine_get_process_definition_xml`: the XML of a version's diagram; null without one. */
export interface VersionXml {
  bpmn20Xml?: string | null
}

/** The shown version's diagram: the screen and the XML of the version it shows. */
export interface ScreenDiagram {
  screen: ProcessScreen
  xml: string | null
}

/** The form's version this page reads; the server names its own in every answer. */
export const FORMAT_VERSION = ScreenFormat.JSON_VERSION

/** A screen in a form this page does not read: a newer server, an older page. */
export class FormatVersionError extends Error {
  readonly formatVersion: unknown

  constructor(formatVersion: unknown) {
    super(
      `engine_get_screen answered in format version ${String(formatVersion)}, and this page reads version ${String(FORMAT_VERSION)}: upgrade the page's @miragon/pulse-* packages to the server's release.`,
    )
    this.name = "FormatVersionError"
    this.formatVersion = formatVersion
  }
}

// The two calls.

/** The process screen of `key`: every version's counts, the newest version's badges. */
export async function readScreen(reader: Reader, key: string): Promise<ProcessScreen> {
  const answer = await reader.call<ScreenAnswer>("engine_get_screen", {
    screen: "process",
    processDefinitionKey: key,
  })
  if (answer.formatVersion !== FORMAT_VERSION) throw new FormatVersionError(answer.formatVersion)
  return answer.data
}

/** The screen and the XML of the version it shows; no call for the XML without one. */
export async function readScreenDiagram(reader: Reader, key: string): Promise<ScreenDiagram> {
  const screen = await readScreen(reader, key)
  if (screen.selected === null) return { screen, xml: null }
  const answer = await reader.call<VersionXml>("engine_get_process_definition_xml", {
    processDefinitionId: screen.selected.id,
  })
  // A renamed field fails the section loud instead of drawing no diagram; null is an engine
  // without the XML.
  if (!("bpmn20Xml" in answer)) {
    throw new Error("engine_get_process_definition_xml answered without bpmn20Xml")
  }
  return { screen, xml: answer.bpmn20Xml ?? null }
}

/**
 * Every read of the page: the page runs each in the sections that show it (sections sharing a
 * call share its answer), the recorder all of them at once.
 */
export const SCREEN_READS = {
  screen: readScreen,
  diagram: readScreenDiagram,
} as const

// What the sections show, from the answers: pure, so the tests hold them apart from the page.

/** The shown version's row of `versions`; none where the screen shows none. */
export function shownVersionOf(screen: ProcessScreen): VersionRow | undefined {
  const id = screen.selected?.id
  return screen.versions.find((row) => row.definition.id === id)
}

/** What the diagram draws: the screen's badges as the shared screens decorate a diagram. */
export function decorationsOf(screen: ProcessScreen): ElementDecorationData[] {
  // The page lists no called process, so its decorations carry no call links.
  return DiagramDecorations.of({ badges: screen.badges, calls: [] })
}

/**
 * The elements with open root incidents, the most first, an undivided one among them (its own
 * unknown); and, apart, those whose calls have, an undivided one among them with its incidents
 * together, the most first.
 */
export function elementIncidentsOf(screen: ProcessScreen): {
  own: ElementBadge[]
  called: ElementBadge[]
} {
  return {
    own: byCount(screen.badges, (badge) => badge.incidents),
    called: byCount(screen.badges, (badge) =>
      badge.undivided ? badge.incidents : (badge.incidentsInCalledInstances ?? 0),
    ),
  }
}

/**
 * Whether the server read the counts per element: where it could not (`unread` names the
 * statistics), the badges are none, so the diagram and the tables by element say the counts were
 * not read, never an element without any.
 */
export function countsPerElementRead(screen: ProcessScreen): boolean {
  return !screen.unread.includes("statistics")
}

/**
 * The open root incidents raised at an element: where the engine left them undivided unknown, or
 * a lower bound where some are known to be raised in it.
 */
export function ownIncidentsOf(badge: ElementBadge): Count {
  if (!badge.undivided) return badge.incidents
  return badge.ownIncidentsAtLeast === undefined ? null : { atLeast: badge.ownIncidentsAtLeast }
}

/** What runs at an element: a lower bound where the engine left it undivided. */
export function runningCountOf(badge: ElementBadge): Count {
  return badge.undivided ? { atLeast: badge.running } : badge.running
}

/**
 * The elements where instances run now, the most first, and every undivided one that holds
 * incidents, since what runs there is a lower bound.
 */
export function runningOf(screen: ProcessScreen): ElementBadge[] {
  return byCount(screen.badges, (badge) => badge.running).concat(
    screen.badges.filter((badge) => badge.undivided && badge.running === 0 && badge.incidents > 0),
  )
}

/** The badges whose `count` is above 0, the highest first, then by element id. */
function byCount(
  badges: readonly ElementBadge[],
  count: (badge: ElementBadge) => number,
): ElementBadge[] {
  return badges
    .filter((badge) => count(badge) > 0)
    .sort((a, b) => count(b) - count(a) || (a.elementId < b.elementId ? -1 : 1))
}
