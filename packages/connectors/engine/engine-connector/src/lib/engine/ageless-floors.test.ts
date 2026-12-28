/**
 * The caches whose answers only identify something (`ageless`, per-engine.ts), by name: what is
 * built on one is as old as if it had not asked it, so a further one is a decision, taken here. One
 * that counts, lists or names a state must not join them: a view would then show it older than it
 * says.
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

/** Each cache `file` makes with `ageless: true`, as `file: name`. */
function agelessIn(file: string): string[] {
  const source = readFileSync(file, "utf8")
  return [...source.matchAll(/ageless: true/g)].map(({ index }) => {
    const [name] = [...source.slice(0, index).matchAll(/^(?:export )?const (\w+) = /gm)].slice(-1)
    return `${relative(SRC, file)}: ${name?.[1] ?? "?"}`
  })
}

describe("the caches that age nothing built on them", () => {
  it("are the diagrams, the process and the tenants a key names and what element counts are kept under", () => {
    expect(modules.flatMap(agelessIn).sort()).toEqual([
      "data/contract/counted-versions.ts: tenantsFloor",
      "data/element-counts.ts: coldFloors",
      "data/element-counts.ts: keptKeys",
      "data/screens/listed-process.ts: listedFloor",
      "lib/bpmn/definition-xml.ts: xmlCache",
    ])
  })
})
