/**
 * The web app's process screen over the engine a call resolved, in any dialect: a process, a key in
 * one tenant (where the request names none, the one engine-core's `ProcessTenants` names on every
 * surface: the key's process without a tenant, else its first tenant by id, which the answer
 * names), in one version (the one its number names among that tenant's, else the latest) with
 * every version and its counts, the
 * badges on the version's diagram, its call targets and the notice that older versions still run,
 * by the screens' builder (`ProcessScreen` of @miragon/pulse-screens/builder) over the engine
 * contract's runtime of the engine (`runtimeOf`), the diagram through the one XML cache
 * (`diagramXmlOf`), serialized by `ScreenJson`: the same JSON the editors' adapters build from the
 * same answers (D2). The versions are primary: their failure is the read's, and a process the
 * engine has no version of is a refusal no retry changes (`UNKNOWN_PROCESS`). The diagram, the
 * element statistics and the called processes are the builder's enrichments, each named in
 * `unread` where its read failed, never a 0. Its element statistics load the engine's database, so
 * the screen stands on the floor of 30 s per caller and arguments (`screen-floor.ts`); a screen an
 * enrichment is missing from is not kept, so a Refresh reads it again. Beside the screen: the
 * selected version in the engine's own web app where the provider's routes know it, and when the
 * versions had answered, by which the web app tells whether it read its list after them.
 */

import { BpmnProcessId, type ProcessRuntime, type TenantVersions } from "@miragon/pulse-engine-core"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { ProcessScreen, type ProcessScreenReads, ScreenJson } from "@miragon/pulse-screens/builder"
import { BuildRecord } from "../../lib/engine/build-record.js"
import { buildProcessCockpitUrl } from "../../lib/engine/cockpit-url.js"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { processOf, type ProcessRequestData, UnknownProcessError } from "./listed-process.js"
import { screenFloor } from "./screen-floor.js"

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
export interface ProcessScreenRequestData extends ProcessRequestData {
  readonly version?: number | undefined
}

/**
 * `read`, which the builder does without where it fails: the floor's build learns of it here, its
 * caller's cancellation too, which fails the screen rather than leave a part of it unread for a call
 * that joined it (`BuildRecord.waitsOn`).
 */
function asEnrichment<T>(read: Promise<T>): Promise<T> {
  BuildRecord.current()?.waitsOn(read)
  return read
}

/**
 * The reads the builder takes of `engine`: the versions of the process already read, its runtime's
 * other reads, the diagram through the one XML cache (per engine and caller), on a miss through the
 * same runtime, whose element statistics and called processes read it too (so a cluster's screen
 * reads the diagram and the cluster's version once), none where the engine has none.
 */
function readsOf(
  engine: RuntimeEngine,
  runtime: ProcessRuntime,
  { versions }: TenantVersions,
): ProcessScreenReads {
  return {
    listVersions: () => Promise.resolve(versions),
    getElementStatistics: (id) => asEnrichment(runtime.getElementStatistics(id)),
    getCalledProcesses: (version) => asEnrichment(runtime.getCalledProcesses(version)),
    getDiagramXml: async (id) => (await diagramXmlOf(engine, id, runtime)) ?? undefined,
  }
}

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

/** How the screen is read: when it began, and the runtime of the call. */
interface ScreenRead {
  readonly now?: () => Date
  /** The call's runtime, which its other reads share; on a miss a runtime of its own. */
  readonly runtime?: ProcessRuntime
}

/** The process screen of `request` on `engine`, read at `now` through `runtime`. */
async function readProcessScreen(
  engine: RuntimeEngine,
  request: ProcessScreenRequestData,
  now: () => Date,
  runtime: ProcessRuntime,
): Promise<ProcessScreenFeedData> {
  const { process, tenantId, version } = request
  const named = await processOf(runtime, request)
  const versionsAnsweredAt = now().toISOString()
  const model = await ProcessScreen.read(
    engine.engineId,
    {
      bpmnProcessId: BpmnProcessId(process),
      tenantId: named.tenantId,
      ...(version === undefined ? {} : { version }),
    },
    readsOf(engine, runtime, named),
    now,
  )
  if (model === undefined) throw new UnknownProcessError(process, tenantId, engine.engineId)
  const screen = ScreenJson.process(model)
  return { ...screen, webApp: webAppOf(engine, screen), versionsAnsweredAt }
}

/** The floor of the process screen: a screen with every enrichment read stays for it. */
const processFloor = screenFloor<ProcessScreenFeedData>({
  keep: ({ unread }) => unread.length === 0,
})

/**
 * The process screen of `request` on `engine`: one read in the floor's 30 s, else read at `now`
 * through the call's `runtime` where it names one.
 */
export function buildProcessScreenData(
  engine: RuntimeEngine,
  request: ProcessScreenRequestData,
  { now = () => new Date(), runtime }: ScreenRead = {},
): Promise<ProcessScreenFeedData> {
  const args = {
    process: request.process,
    tenantId: request.tenantId ?? null,
    version: request.version ?? null,
  }
  return processFloor(engine, args, () =>
    readProcessScreen(engine, request, now, partOf(engine, runtime)),
  )
}
