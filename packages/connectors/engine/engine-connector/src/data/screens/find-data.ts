/**
 * What the web app's search finds on the engine a call resolved, in any dialect: the instance with
 * the text as its id and up to 20 with it as their exact business key, running and ended, by the
 * screens' builder (`Finder` of @miragon/pulse-screens/builder) over the engine contract's runtime
 * its floors hand it, serialized by `ScreenJson`: the same JSON the editors' adapters build
 * from the same answers (D2). The hits are primary, so a failed search fails the read; where
 * the engine's history misses running instances (Camunda 7 at history level NONE, a history cleaned
 * up while instances ran), the screen names the gap, which a failed read of it leaves out, never a
 * guess, and on Camunda 7 the search asks the runtime too for the running instances with the text
 * as their id or exact business key (C7Runtime's `findRunning`, the search's alone): its hits are
 * the screen's, so its failure fails the read, and an ended instance stays unfound, which the
 * screen says (`searchedRuntime`). The page asks every engine apart, so an engine's refusal or
 * failure is its own. The searches load the engine's database, so a caller's searches of a text
 * stand on the floor of 30 s per caller and text (`floor`), which a Refresh repeats, the runtime's
 * too; the history's gap reads the whole engine whatever was searched (its processes, then its
 * history's count), so it stands on a floor of its own per caller and engine, which every text
 * shares and a failed read never holds. All three keep their 30 s through a write. Whether the
 * history misses anything decides what is searched, so the screen is as old as that read too,
 * though its hits were read since.
 */

import type { FindScreenData } from "@miragon/pulse-screens"
import { Finder, type FinderReads, ScreenJson } from "@miragon/pulse-screens/builder"
import { enrichment, floor, type Reading, view } from "../../lib/engine/floor.js"

const searchFloor = floor(
  ({ runtime, sentAt }, text: string) => Finder.search(text, runtime, () => sentAt),
  { outlivesWrites: true },
)

const searchGapFloor = floor(({ runtime }) => Finder.historyGap(runtime), { outlivesWrites: true })

const runningFloor = floor(
  ({ runtime }, text: string) => {
    // A Camunda 7 engine's runtime reads its running instances too (`C7Runtime.findRunning`).
    const reads: FinderReads = runtime
    return Finder.running(text, reads)
  },
  { outlivesWrites: true },
)

/**
 * What a text finds on an engine: the searches, the history's gap and, where the history misses
 * running instances, the runtime's running instances, each on its floor.
 */
export const buildFindData = view(
  async ({ engine }: Reading, text: string): Promise<FindScreenData> => {
    const [searched, gap] = await Promise.all([
      searchFloor(engine, text),
      enrichment(searchGapFloor(engine)),
    ])
    const running = gap === null ? undefined : await runningFloor(engine, text)
    const facts = {
      engine: engine.engineId,
      ...searched,
      historyGap: gap ?? undefined,
      ...(running === undefined ? {} : { running }),
    }
    return ScreenJson.find(Finder.of(facts))
  },
)
