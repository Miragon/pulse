/**
 * The web app's engine screen over the engine a call resolved, in any dialect: its numbers by the
 * screens' builder (`EngineScreen` of @miragon/pulse-screens/builder) over the engine contract's
 * runtime of the engine (`runtimeOf`: c7-core's `C7Runtime` over the server's SDK wire, c8-core's
 * `C8Runtime` over its Camunda 8 wire), serialized by `ScreenJson`, the same JSON the editors'
 * adapters build from the same answers (D2). The list of processes is primary and fails the read;
 * what the engine says it is degrades to null (`info`), never a guess. Beside it the engine's own
 * web app, where the profile or the provider knows its address. Its reads load the engine's
 * database (Camunda 7's definition statistics over every running instance, a Camunda 8 cluster's
 * incident search per process with an instance with incident), so the screen stands on the floor of
 * 30 s per caller (`screen-floor.ts`), part by part: its list of processes on one floor
 * (`readEngineProcesses`, which the verdict reads its root incidents from, and which a write on the
 * engine drops), what the engine says it is on another. Each part stays for its 30 s once the
 * engine gave it, whatever the other did, so a screen without what the engine says it is asks the
 * engine again for that alone, and the verdict after it asks for no second statistics; a part the
 * engine did not give is kept for no one, but a cluster's list past its cap of 10,000 rows: that
 * failure stays for the list's 30 s (owner decision Q1 of #941), so the screen and the other views
 * of the list, which keep failing past it, send its 20 pages of statistics once in them.
 */

import type { DefinitionSummary } from "@miragon/pulse-engine-core"
import type { EngineScreenData } from "@miragon/pulse-screens"
import { EngineScreen, ScreenJson } from "@miragon/pulse-screens/builder"
import { pastTheCap } from "../../lib/engine/cluster-judgement.js"
import { buildEngineCockpitUrl, webAppUrlOf } from "../../lib/engine/cockpit-url.js"
import { enrichment, floor, type Reading, view } from "../../lib/engine/floor.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"

/** An engine's own web app: its address and its vendor's name, which the link names. */
interface EngineWebAppData {
  readonly url: string
  readonly vendor: string
}

/** The engine screen's feed: the screen's JSON form and the engine's own web app, null without one. */
export interface EngineScreenFeedData extends EngineScreenData {
  readonly webApp: EngineWebAppData | null
}

/**
 * The engine's own web app, by its name (the provider's, else its vendor's): a Camunda 7 engine's
 * from the profile's `cockpitUrl` or the base its provider derives from the REST root, another
 * dialect's from the profile's `cockpitUrl` alone (a Camunda 8 cluster's Operate).
 */
function webAppOf(engine: RuntimeEngine): EngineWebAppData | null {
  const url = "client" in engine ? buildEngineCockpitUrl(engine) : webAppUrlOf(engine.cockpitUrl)
  const { webApp, displayName } = engine.provider.branding
  return url === null ? null : { url, vendor: webApp ?? displayName }
}

/** An engine's list of processes as the screens' builder takes it, and when it was read. */
interface EngineProcesses {
  readonly asOf: Date
  readonly definitions: readonly DefinitionSummary[]
}

/**
 * The list of processes of an engine with their counts (Camunda 7's definition statistics with the
 * root incidents, a Camunda 8 cluster's incident search per process in trouble): one read in 30 s,
 * which the engine screen, the verdict and the cockpit share, or until a write on the engine, after
 * which every caller reads the counts anew. A cluster's failure past its cap stays as a list does.
 */
export const readEngineProcesses = floor(
  async ({ runtime, sentAt }): Promise<EngineProcesses> => ({
    asOf: sentAt,
    definitions: await runtime.listDefinitions(),
  }),
  { keepsFailure: pastTheCap },
)

/** What an engine says it is: what it said stays 30 s; where it said nothing, nothing. */
const engineInfo = floor(({ runtime }) => runtime.describeEngine(), { outlivesWrites: true })

/**
 * The engine screen from its parts, each on its floor: its list of processes, whose time the screen
 * names, and beside it what the engine says it is. What the engine says it is asks first, so where
 * the parts share a read that fails (a cluster's version), it is the part the screen does without
 * that failed, and the list, which waited on that read, reads it once itself (`partOf`).
 */
export const buildEngineScreenData = view(
  async ({ engine }: Reading): Promise<EngineScreenFeedData> => {
    const [info, { asOf, definitions }] = await Promise.all([
      enrichment(engineInfo(engine)),
      readEngineProcesses(engine),
    ])
    const facts = { engine: engine.engineId, asOf, definitions, info: info ?? undefined }
    return { ...ScreenJson.engine(EngineScreen.of(facts)), webApp: webAppOf(engine) }
  },
)
