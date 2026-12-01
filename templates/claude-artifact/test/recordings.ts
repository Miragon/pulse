import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pageKeyOf, variantOf, type Fixture } from "../fixtures/fixture.ts"
import * as config from "../src/page.config.ts"
import { VARIANT, type Variant } from "../src/page.config.ts"

/**
 * The recordings in fixtures/ (`pnpm record`), for the tests: the page's own and, while a copy
 * keeps them, the template's examples of every variant (`miraveloLeasing.json` of the `camunda7`
 * dashboard, `pulse-order.json` of the `camunda8` process screen, `first-line.json` of the
 * `connector` page), so a variant's page is tested wherever a recording of it is at hand.
 */

// A path, not a URL: under happy-dom a module's URL is no file URL.
const DIR = join(import.meta.dirname, "../fixtures")

/** The files of fixtures/, by name. */
export const RECORDING_FILES = readdirSync(DIR)
  .filter((name) => name.endsWith(".json"))
  .sort()

/** The recording in fixtures/ named `name`. */
export function recordingNamed(name: string): Fixture {
  return JSON.parse(readFileSync(join(DIR, name), "utf8")) as Fixture
}

/**
 * The page's key, `PAGE_KEY` of src/page.config.ts, which names its recording: a copy that still
 * sets `PROCESS_KEY` fails here with what to rename (`pageKeyOf`).
 */
export const PAGE_RECORDING = `${pageKeyOf(config)}.json`

/**
 * The recording a variant's page is tested on: the page's own where the page is of that variant,
 * else the first recording of it fixtures/ holds (a template example the copy keeps); none in a
 * copy that holds none, whose tests of that variant are then skipped.
 */
export function recordingOf(variant: Variant): Fixture | undefined {
  if (variant === VARIANT) return recordingNamed(PAGE_RECORDING)
  return RECORDING_FILES.map(recordingNamed).find((fixture) => variantOf(fixture) === variant)
}
