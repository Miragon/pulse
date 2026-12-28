/**
 * What a floor's words decide, by name (floor.ts, `ageless` in per-engine.ts too), so that a word
 * added, changed or left out is a decision, taken here:
 *
 * - `ageless`, a cache whose answers only identify something: what is built on one is as old as if it
 *   had not asked it. One that counts, lists or names a state must not join them: a view would then
 *   show it older than it says;
 * - `outlivesWrites`, a floor a write on its engine leaves (that each does,
 *   data/floors-through-a-write.wire.test.ts holds): any other shows the counts from before the
 *   write to a caller told to check them;
 * - `holds`, how many answers a floor keeps per caller and for how many callers: with too few, two
 *   people reading in turn send each read to the engine's database again.
 */

import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../..")

/** The shipped modules of the package: every source but its tests and their support. */
const modules = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|test-support/.test(file))
  .map((file) => join(SRC, file))

/** Each cache of the modules that says `word`, as `file: name`, with the value `word` captures. */
function saying(word: RegExp): string[] {
  const inFile = (file: string) => {
    const source = readFileSync(file, "utf8")
    return [...source.matchAll(word)].map(({ index, 1: value }) => {
      const [name] = [...source.slice(0, index).matchAll(/^(?:export )?const (\w+) = /gm)].slice(-1)
      const said = `${relative(SRC, file)}: ${name?.[1] ?? "?"}`
      return value === undefined ? said : `${said} ${value}`
    })
  }
  return modules.flatMap(inFile).sort()
}

describe("the caches that age nothing built on them", () => {
  it("are the diagrams, the process and the tenants a key names and when element counts were chosen", () => {
    expect(saying(/ageless: true/g)).toEqual([
      "data/contract/counted-versions.ts: tenantsFloor",
      "data/element-counts.ts: coldFloors",
      "data/screens/listed-process.ts: listedFloor",
      "lib/bpmn/definition-xml.ts: xmlCache",
    ])
  })
})

describe("the floors a write on their engine leaves", () => {
  it("are what the engine says it is, the web app's lists and screens and the Throughput", () => {
    expect(saying(/outlivesWrites: true/g)).toEqual([
      "data/activity-throughput.ts: throughputFloor",
      "data/screens/engine-screen-data.ts: engineInfo",
      "data/screens/find-data.ts: runningFloor",
      "data/screens/find-data.ts: searchFloor",
      "data/screens/find-data.ts: searchGapFloor",
      "data/screens/instance-list-data.ts: buildEngineInstanceListData",
      "data/screens/instance-list-data.ts: buildInstanceListData",
      "data/screens/instance-list-data.ts: buildProcessInstanceListData",
      "data/screens/instance-list-form.ts: gapFloor",
      "data/screens/process-screen-data.ts: buildProcessScreenData",
      "data/screens/variable-names-data.ts: buildVariableNamesData",
      "data/screens/verdict-data.ts: buildEngineVerdictData",
    ])
  })
})

describe("the floors that hold more or fewer answers than the common 8 for 32 callers", () => {
  it("say how many, and for how many callers", () => {
    expect(saying(/\bholds: (\{[^}]*\})/g)).toEqual([
      "data/activity-counts-data.ts: countsFloor { answers: 4 }",
      "data/activity-throughput.ts: throughputFloor { callers: 16 }",
      "data/contract/activity-counts.ts: clusterCountsFloor { answers: 32, callers: 1 }",
      "data/contract/job-counts.ts: countFailedJobs { answers: Infinity }",
      "data/contract/task-counts.ts: countKeyOpenTasks { answers: 64, callers: 1 }",
      "data/contract/task-counts.ts: countOpenTasks { answers: 64, callers: 1 }",
      "data/element-counts.ts: versionFloor { answers: Infinity, callers: 16 }",
      "data/process-stats-floor.ts: statsFloor { answers: 4 }",
      "data/running-open-tasks.ts: openTasksFloor { answers: 4, callers: 16 }",
      "data/screens/cause-walks.ts: walkCamunda7 { answers: 2, callers: 16 }",
    ])
  })
})
