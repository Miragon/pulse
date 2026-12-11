// @ts-check
import assert from "node:assert/strict"
import path from "node:path"
import { describe, it } from "node:test"
import { KIT_SURFACE, UNEXPORTED_TYPES } from "./kit-surface.mjs"
import { readUnexportedTypes } from "./kit-surface-reader.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The guard against a type a public signature names that no entry exports (UNEXPORTED_TYPES of
 * scripts/kit-surface.mjs) beyond the kit, whose two packages run it in their own
 * test/kit-surface.test.ts: over every entry of the engine module, which the starter imports beside
 * them (owner decision 2026-12-10), so a customer's code that names a type the module's `.` or
 * `./widgets` hands it can import it. Reads the declarations the module's build would write now
 * (scripts/kit-surface-declarations.mjs), never a last build of its own; those of the packages it
 * imports from their dist/, so `pnpm build` runs first.
 */

const ENGINE_CONNECTOR = path.join(REPO_ROOT, "packages/connectors/engine/engine-connector")

describe("the types a signature of the engine module names", () => {
  it("are exported by an entry, but the ones UNEXPORTED_TYPES decides out", () => {
    assert.deepEqual(readUnexportedTypes(ENGINE_CONNECTOR, { fromSource: true }), [])
  })

  it("are the only ones beyond the kit's packages UNEXPORTED_TYPES lists, so each list is read", () => {
    const beyond = Object.keys(UNEXPORTED_TYPES).filter((name) => !Object.hasOwn(KIT_SURFACE, name))
    assert.deepEqual(beyond, ["@miragon/pulse-engine-connector"])
  })
})
