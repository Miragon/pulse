/**
 * The recording script of c7-core's recorded screen engine (`C7_SCREEN_ENGINE`, its
 * src/testing/screen-engine.json, #941): it records only with RECORD_C7_SCREENS=1, which
 * `record:c7-screens` of this package sets (Docker), and `pnpm record:c7-screens` from the
 * repository's root runs it, then builds c7-core and holds the C7 adapter's screens to what it
 * wrote. Every other run skips it, `pnpm test` among them, and loads none of its engine code.
 *
 * It starts operaton/operaton:2.1.5 at history level FULL, seeds the conformance kit's world with
 * c7-core's `seedC7World` and the diagrams of c7-core's world/, puts a recording proxy in front of
 * it and reads, with the clock held at one instant (`asOf`, the second after the seed), every
 * screen of the recording over the server's SDK wire (screen-engine.test-support.ts); then it
 * writes the engine's answers and the screens. It fails where the recorded engine could not replay
 * an answer (recording-proxy.test-support.ts).
 */

import { readFileSync, writeFileSync } from "node:fs"
import { expect, test } from "vitest"

const RECORDING_RUN = process.env.RECORD_C7_SCREENS === "1"
if (RECORDING_RUN && process.env.CI) {
  throw new Error("RECORD_C7_SCREENS is forbidden in CI: the recording changes only by a diff.")
}

const IMAGE = "operaton/operaton:2.1.5"
/** An engine to start and seed, then the reads: well past a test's usual limit. */
const RECORDING_TAKES_MS = 600_000
const RECORDING = new URL(
  "../../../../../c7/c7-core/src/testing/screen-engine.json",
  import.meta.url,
)
const ENGINE = "conformance"

const ABOUT =
  "The answers of one engine of the Camunda 7 REST family to the reads of the screens Pulse's " +
  "surfaces share, recorded by pnpm record:c7-screens from the conformance world of " +
  "@miragon/pulse-engine-core/testing seeded by seedC7World into operaton/operaton:2.1.5 at " +
  "history level full, and the screens every C7 wire of Pulse builds from them at asOf, in the " +
  "JSON form of @miragon/pulse-screens: the engine screen; the instance screens of DSP-3001, " +
  "which waits at its call activity for the incident of the instance it called, and of that " +
  "called instance; the process screens of pulse-order at its latest version and at its version " +
  "1 and of pulse-dispatch, whose call activity waits for that incident; the first page of every " +
  "instance of pulse-order's version 1, running and ended, with the counts of each scope; and " +
  "what the finder finds by the business key ORD-1003, that ended instance, and by the id of the " +
  "instance DSP-3001 called, which runs with its incident. Every id the answers name is this " +
  "engine's, so the screens read the same instances and versions; c7-core's board engine " +
  "recording is a run of its own with ids of its own."

/** A world diagram, read from c7-core's world/ in the repository. */
function worldDiagram(process: string): string {
  return readFileSync(new URL(`../../../../../c7/c7-core/world/${process}.bpmn`, import.meta.url), {
    encoding: "utf8",
  })
}

/** The kit's world seeded into the engine at `url`: DSP-3001's id and pulse-order v1's. */
async function seedWorld(url: string) {
  const { seedC7World } = await import("@miragon/pulse-c7-core/testing")
  const { WORLD_DEPLOYMENTS, WORLD_INSTANCES, WORLD_LOCAL_VARIABLE } =
    await import("@miragon/pulse-engine-core/testing")
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
  const world = await seedC7World(
    { url, send: (target, request) => fetch(target, request), wait },
    {
      deployments: WORLD_DEPLOYMENTS,
      instances: WORLD_INSTANCES,
      localVariable: WORLD_LOCAL_VARIABLE,
      diagrams: Object.fromEntries(
        WORLD_DEPLOYMENTS.map(({ process }) => [process, worldDiagram(process)]),
      ),
    },
  )
  return { dispatch: world.instanceIds["DSP-3001"], olderOrder: world.definitionIds["order@1"] }
}

test.skipIf(!RECORDING_RUN)(
  "records the conformance world's screens on Operaton 2.1.5 at history level full",
  async () => {
    const { startC7Engine } = await import("./status-world.test-support.js")
    const { startRecordingProxy } = await import("./recording-proxy.test-support.js")
    const { readScreens } = await import("./screen-engine.test-support.js")
    const engine = await startC7Engine(IMAGE, "full")
    try {
      const subjects = await seedWorld(engine.url)
      const asOf = new Date(Math.ceil(Date.now() / 1000) * 1000)
      const proxy = await startRecordingProxy(new URL(engine.url).origin)
      try {
        const profile = { url: `${proxy.origin}/engine-rest`, flavor: "operaton" }
        const expected = await readScreens(ENGINE, profile, subjects, asOf)
        expect(proxy.problems).toEqual([])
        const recording = {
          about: ABOUT,
          engine: ENGINE,
          asOf: asOf.toISOString(),
          answers: proxy.answers(),
          expected,
        }
        writeFileSync(RECORDING, `${JSON.stringify(recording, undefined, 2)}\n`)
      } finally {
        await proxy.close()
      }
    } finally {
      await engine.stop()
    }
  },
  RECORDING_TAKES_MS,
)
