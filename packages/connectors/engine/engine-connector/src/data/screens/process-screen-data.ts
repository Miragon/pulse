/**
 * The web app's process screen over the engine a call resolved, in any dialect: a process, a key in
 * one tenant (where the request names none, the one engine-core's `ProcessTenants` names on every
 * surface: the key's process without a tenant, else its first tenant by id, which the answer
 * names), in one version (the one its number names among that tenant's, else the latest) with every
 * version and its counts, the badges on the version's diagram, its call targets and the notice that
 * older versions still run, by the screens' builder (`ProcessScreen` of
 * @miragon/pulse-screens/builder) over the engine contract's runtime of the engine (`runtimeOf`),
 * the diagram through the one XML cache (`diagramXmlOf`), serialized by `ScreenJson`: the same JSON
 * the editors' adapters build from the same answers (D2). The versions are primary: their failure
 * is the read's, and a process the engine has no version of is a refusal no retry changes
 * (`UNKNOWN_PROCESS`). The diagram, the element statistics and the called processes are the
 * builder's enrichments, each named in `unread` where its read failed, never a 0. Its element
 * statistics load the engine's database, so the screen stands on the floor of 30 s per caller and
 * arguments (`floor`), which it keeps through a write; a screen that names a part `unread` is not
 * kept, so a Refresh reads it again. Beside the screen: the selected version in the engine's own
 * web app where the provider's routes know it, and when the versions had answered, by which the web
 * app tells whether it read its list after them.
 */

import { BpmnProcessId, type ProcessRuntime, type TenantVersions } from "@miragon/pulse-engine-core"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { ProcessScreen, type ProcessScreenReads, ScreenJson } from "@miragon/pulse-screens/builder"
import { buildProcessCockpitUrl } from "../../lib/engine/cockpit-url.js"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import { enrichment, floor, type FloorReading, type Reading } from "../../lib/engine/floor.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { processOf, type ProcessRequestData, UnknownProcessError } from "./listed-process.js"

/** A version in the engine's own web app: its address and its vendor's name, which the link names. */
interface ProcessWebAppData {
  readonly url: string
  readonly vendor: string
}

/** The process screen's feed: the screen's JSON form and what only the web app reads beside it. */
export interface ProcessScreenFeedData extends ProcessScreenData {
  /** The selected version in the engine's web app. */
  readonly webApp: ProcessWebAppData | null
  /**
   * When the versions had answered, later than `asOf`, which is as old as their read's start: a
   * list read no earlier than it was read after them.
   */
  readonly versionsAnsweredAt: string
}

/**
 * What the feed takes: the process's BPMN process ID, its tenant (none without it) and the number
 * of the version to show.
 */
interface ProcessScreenRequestData extends ProcessRequestData {
  readonly version?: number | undefined
}

/**
 * The reads the builder takes of an engine: the versions of the process already read, its runtime's
 * other reads, the diagram through the one XML cache (per engine and caller), on a miss through the
 * same runtime, whose element statistics and called processes read it too (so a cluster's screen
 * reads the diagram and the cluster's version once), none where the engine has none.
 */
const readsOf = (
  { engine, runtime }: Reading,
  { versions }: TenantVersions,
): ProcessScreenReads => ({
  listVersions: () => Promise.resolve(versions),
  getElementStatistics: (id) => runtime.getElementStatistics(id),
  getCalledProcesses: (version) => runtime.getCalledProcesses(version),
  getDiagramXml: async (id) => (await diagramXmlOf(engine, id, runtime)) ?? undefined,
})

/** The selected version in the engine's web app: a Camunda 7 engine's by its provider's route, else none. */
function webAppOf(engine: RuntimeEngine, screen: ProcessScreenData): ProcessWebAppData | null {
  const { selected } = screen
  if (!("client" in engine) || selected === null) return null
  const url = buildProcessCockpitUrl(engine, {
    key: selected.bpmnProcessId,
    version: selected.version,
    definitionId: selected.id,
  })
  return url === null ? null : { url, vendor: engine.provider.branding.displayName }
}

/**
 * The process screen `request` asks for. A part it names `unread` is missing from it whatever the
 * engine answered, a version it gives no diagram of among them, so the floor keeps no such screen.
 */
async function readProcessScreen(
  reading: FloorReading,
  request: ProcessScreenRequestData,
): Promise<ProcessScreenFeedData> {
  const { engine, runtime, sentAt } = reading
  const { process, tenantId, version } = request
  const named = await processOf(runtime, request)
  const versionsAnsweredAt = new Date().toISOString()
  const model = await ProcessScreen.read(
    engine.engineId,
    {
      bpmnProcessId: BpmnProcessId(process),
      tenantId: named.tenantId,
      ...(version === undefined ? {} : { version }),
    },
    readsOf(reading, named),
    () => sentAt,
  )
  if (model === undefined) throw new UnknownProcessError(process, tenantId, engine.engineId)
  const screen = ScreenJson.process(model)
  const { unread } = screen
  if (unread.length > 0) await enrichment(Promise.reject(new Error(`Unread: ${unread.join()}`)))
  return { ...screen, webApp: webAppOf(engine, screen), versionsAnsweredAt }
}

/** Asks for the process screen; through `call`'s runtime every build of the call reads without it too. */
type AsksProcessScreen = (
  engine: RuntimeEngine,
  request: ProcessScreenRequestData,
  call?: { readonly runtime: ProcessRuntime },
) => Promise<ProcessScreenFeedData>

/** The process screen of a request on an engine: one read in the floor's 30 s. */
export const buildProcessScreenData: AsksProcessScreen = floor(readProcessScreen, {
  outlivesWrites: true,
})
