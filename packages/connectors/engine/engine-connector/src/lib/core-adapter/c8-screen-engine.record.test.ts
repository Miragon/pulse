/**
 * The recording script of c8-core's recorded screen engine (`C8_SCREEN_ENGINE`, its
 * src/testing/screen-engine.json, #941): it records only with RECORD_C8_SCREENS=1, which
 * `record:c8-screens` of this package sets (Docker), and `pnpm record:c8-screens` from the
 * repository's root runs it, then builds c8-core and holds the C8 adapter's screens to what it
 * wrote. Every other run skips it, `pnpm test` among them, and loads none of its engine code.
 *
 * It starts camunda/camunda:8.10.9 on H2 without security (c8-cluster.test-support.ts), seeds the
 * conformance kit's world (c8-world-seed.test-support.ts), waits until every screen of the
 * recording holds the figures the kit's fixed world gives (`WORLD_SCREENS`), as the cluster
 * exports what the seed raised, puts a recording proxy in front of it and reads, with the clock
 * held at one instant (`asOf`, the second after the export), every screen over the server's Camunda
 * 8 wire (screen-engine.test-support.ts); then it writes the cluster's answers and the screens. It
 * fails where the recorded engine could not replay an answer (recording-proxy.test-support.ts).
 */

import fs from "node:fs"
import { expect, test } from "vitest"
import type { readScreens, ScreenSubjects } from "./screen-engine.test-support.js"

const RECORDING_RUN = process.env.RECORD_C8_SCREENS === "1"
if (RECORDING_RUN && process.env.CI) {
  throw new Error("RECORD_C8_SCREENS is forbidden in CI: the recording changes only by a diff.")
}

const IMAGE = "camunda/camunda:8.10.9"
/** A cluster to start, seed and wait for, then the reads: well past a test's usual limit. */
const RECORDING_TAKES_MS = 600_000
/** How long the cluster may take to export what the seed raised. */
const EXPORTED_WITHIN_MS = 120_000
const RECORDING = new URL(
  "../../../../../c8/c8-core/src/testing/screen-engine.json",
  import.meta.url,
)
const ENGINE = "c8-conformance"

const ABOUT =
  "The answers of one cluster of Camunda 8 to the reads of the screens Pulse's surfaces share, " +
  "under /v2, recorded by pnpm record:c8-screens from the world C8WorldSeed seeds on " +
  "camunda/camunda:8.10.9 with H2 and no security, once every screen held the figures of the " +
  "conformance kit's fixed world, and the screens every Camunda 8 wire of Pulse builds from them " +
  "at asOf, in the JSON form of @miragon/pulse-screens: the engine screen; the instance screens " +
  "of DSP-3001, which waits at its call activity for the incident of the instance it called, and " +
  "of that called instance; the process screens of pulse-order at its latest version and at its " +
  "version 1 and of pulse-dispatch, whose call activity waits for that incident; the first page " +
  "of every instance of pulse-order's version 1, running and ended, with the counts of each " +
  "scope; and what the finder finds by the business key ORD-1003, that ended instance, and by " +
  "the key of the instance DSP-3001 called, which runs with its incident and carries its " +
  "caller's business id DSP-3001, as Camunda 8 hands a called instance its caller's. Every key " +
  "the answers name is this cluster's, so the screens read the same instances and versions."

/** The screens a run reads, of which the wait compares all but the search by the called key. */
type Screens = Omit<Awaited<ReturnType<typeof readScreens>>, "findById">

/**
 * The figures of `screens` the wait compares with the kit's fixed world: every screen but what the
 * finder finds by the called instance's key, which carries its caller's business id on a cluster.
 */
async function figuresOf(screens: Screens) {
  const { ScreenFigures } = await import("@miragon/pulse-screens/testing")
  return {
    engine: ScreenFigures.engine(screens.engine),
    instance: ScreenFigures.instance(screens.instance),
    calledInstance: ScreenFigures.instance(screens.calledInstance),
    process: ScreenFigures.process(screens.process),
    olderVersion: ScreenFigures.process(screens.olderVersion),
    callingProcess: ScreenFigures.process(screens.callingProcess),
    instanceList: ScreenFigures.instanceList(screens.instanceList),
    find: ScreenFigures.find(screens.find),
  }
}

/** Waits until every screen on the cluster at `url` holds the kit world's figures. */
async function untilWorldFigures(url: string, subjects: ScreenSubjects): Promise<void> {
  const { WORLD_SCREENS } = await import("@miragon/pulse-screens/testing")
  const { readScreens } = await import("./screen-engine.test-support.js")
  const world = await figuresOf(WORLD_SCREENS)
  const deadline = Date.now() + EXPORTED_WITHIN_MS
  for (;;) {
    const read = await readScreens(ENGINE, { url, flavor: "camunda8" }, subjects, new Date()).then(
      (screens) => figuresOf(screens),
      (error: unknown) => String(error),
    )
    if (JSON.stringify(read) === JSON.stringify(world)) return
    if (Date.now() > deadline) throw new Error(`not exported: ${JSON.stringify(read)}`)
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

test.skipIf(!RECORDING_RUN)(
  "records the conformance world's screens on a cluster of camunda/camunda:8.10.9",
  async () => {
    const { startC8Cluster } = await import("./c8-cluster.test-support.js")
    const { seedC8World } = await import("./c8-world-seed.test-support.js")
    const { startRecordingProxy } = await import("./recording-proxy.test-support.js")
    const { readScreens } = await import("./screen-engine.test-support.js")
    const cluster = await startC8Cluster(IMAGE)
    try {
      expect(cluster.reader).toEqual({ type: "none" })
      const world = await seedC8World(cluster)
      const subjects = {
        dispatch: world.instanceIds["DSP-3001"],
        olderOrder: world.definitionIds["order@1"],
      }
      await untilWorldFigures(cluster.url, subjects)
      const asOf = new Date(Math.ceil(Date.now() / 1000) * 1000 + 1000)
      const proxy = await startRecordingProxy(new URL(cluster.url).origin)
      try {
        const profile = { url: `${proxy.origin}/v2`, flavor: "camunda8" }
        const expected = await readScreens(ENGINE, profile, subjects, asOf)
        expect(proxy.problems).toEqual([])
        const recording = {
          about: ABOUT,
          engine: ENGINE,
          asOf: asOf.toISOString(),
          answers: proxy.answers(),
          expected,
        }
        fs.writeFileSync(RECORDING, `${JSON.stringify(recording, undefined, 2)}\n`)
      } finally {
        await proxy.close()
      }
    } finally {
      await cluster.stop()
    }
  },
  RECORDING_TAKES_MS,
)
