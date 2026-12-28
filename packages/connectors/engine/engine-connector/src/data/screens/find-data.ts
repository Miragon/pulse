/**
 * What the web app's search finds on the engine a call resolved, in any dialect: the instance with
 * the text as its id and up to 20 with it as their exact business key, running and ended, by the
 * screens' builder (`Finder` of @miragon/pulse-screens/builder) over the engine contract's runtime
 * of the engine (`runtimeOf`), serialized by `ScreenJson`: the same JSON the editors' adapters
 * build from the same answers (D2). The hits are primary, so a failed search fails the read; where
 * the engine's history misses running instances (Camunda 7 at history level NONE, a history cleaned
 * up while instances ran), the screen names the gap, which a failed read of it leaves out, never a
 * guess, and on Camunda 7 the search asks the runtime too for the running instances with the text
 * as their id or exact business key (C7Runtime's `findRunning`, the search's alone): its hits are
 * the screen's, so its failure fails the read, and an ended instance stays unfound, which the
 * screen says (`searchedRuntime`). The page asks every engine apart, so an engine's refusal or
 * failure is its own. The searches load the engine's database, so a caller's searches of a text
 * stand on the floor of 30 s per caller and text (`screen-floor.ts`), which a Refresh repeats, the
 * runtime's too; the history's gap reads the whole engine whatever was searched (its processes,
 * then its history's count), so it stands on a floor of its own per caller and engine, which every
 * text shares and a failed read never holds. Whether the history misses anything decides what is
 * searched, so the screen is as old as that read too, though its hits were read since.
 */

import type { FindScreenData, HistoryGapData } from "@miragon/pulse-screens"
import {
  Finder,
  type FinderReads,
  type FindSearch,
  type RunningFinds,
  ScreenJson,
} from "@miragon/pulse-screens/builder"
import { c7RuntimeOf, runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { screenFloor } from "./screen-floor.js"

const searchFloor = screenFloor<FindSearch>()

const gapFloor = screenFloor<HistoryGapData | null>()

const runningFloor = screenFloor<RunningFinds | undefined>()

/** The engine's reads of the search: Camunda 7's with the runtime's running instances. */
function readsOf(engine: RuntimeEngine): FinderReads {
  return "client" in engine ? c7RuntimeOf(engine.client) : runtimeOf(engine)
}

/**
 * What `text` finds on `engine` at `now`: the searches, the history's gap and, where the history
 * misses running instances, the runtime's running instances, each on its floor.
 */
export async function buildFindData(
  engine: RuntimeEngine,
  text: string,
  now: () => Date = () => new Date(),
): Promise<FindScreenData> {
  const reads = readsOf(engine)
  const [searched, historyGap] = await Promise.all([
    searchFloor(engine, { text }, () => Finder.search(text, reads, now)),
    gapFloor(engine, {}, () => Finder.historyGap(reads)).then(
      (gap) => gap ?? undefined,
      () => undefined,
    ),
  ])
  const running =
    historyGap === undefined
      ? undefined
      : await runningFloor(engine, { text }, () => Finder.running(text, reads))
  const facts = {
    engine: engine.engineId,
    ...searched,
    historyGap,
    ...(running === undefined ? {} : { running }),
  }
  return ScreenJson.find(Finder.of(facts))
}
