/**
 * What `pulse inspect` prints of the live cluster, held to what it prints over c8-core's recording
 * of the same world (the output golden `outputs-c8/inspect.json`, of DSP-3001 with its path and
 * stacktraces). A run differs from the recording in the cluster's keys, its times and durations, and
 * in those alone: {@link instanceFormOf} numbers each key by its first place, so a wait, an incident
 * or a called instance that names another instance still differs, puts a mark in place of each time
 * and duration, and keeps every other value as printed.
 */

import { readFileSync } from "node:fs"
import { required } from "../support/expect.js"

const GOLDEN = new URL("../../__golden__/outputs-c8/inspect.json", import.meta.url)

/** What `pulse inspect` prints of DSP-3001 over the recording. */
export function recordedInspection(): unknown {
  const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as { readonly stdoutLines: string[] }
  return JSON.parse(required(golden.stdoutLines[0], "a line of the golden inspect"))
}

const KEY = /^\d{16,19}$/
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/

/** `printed` with a number for each key and a mark for each time and duration. */
export function instanceFormOf(printed: unknown): unknown {
  const keys = new Map<string, string>()
  const formed = JSON.stringify(printed, (name, value: unknown) => {
    if (name === "durationMs") return "<ms>"
    if (typeof value !== "string") return value
    if (TIME.test(value)) return "<time>"
    if (!KEY.test(value)) return value
    const mark = keys.get(value) ?? `<key ${String(keys.size + 1)}>`
    keys.set(value, mark)
    return mark
  })
  return JSON.parse(formed)
}
