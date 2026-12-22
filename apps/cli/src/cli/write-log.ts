/**
 * The log of writes: one JSON line per write request that leaves, and one with the same `id` once
 * its outcome is known, in the file `writeLogPath` names, so an unattended run shows afterwards
 * what it sent. A `sent` that no other line settles belongs to a run that ended in between: its
 * outcome is unknown. A line holds no body, query, header, answer or secret (src/http/record.ts).
 * A log that cannot be written changes nothing about a command: the write goes out, and the run
 * warns once.
 */

import { pathModule, reasonOf, writeLogPath } from "../config/file.js"
import { ENV, type ResolvedConfig } from "../config/types.js"
import type { NoteWrite } from "../http/record.js"
import type { Runtime } from "../runtime.js"
import { hexOf } from "../util.js"
import { VERSION } from "../version.js"

/** Random bytes of an `id`. */
const ID_BYTES = 8

function warning(path: string, error: unknown): string {
  return `Warning: pulse cannot note this run's writes in ${path} (${reasonOf(error)}); they go out all the same. ${ENV.writeLog} names another file, or off to keep no log.\n`
}

/** Appends lines to the log (0600, its directory 0700) and warns of the first that fails. */
function appender(path: string, runtime: Runtime): (entry: object) => Promise<void> {
  const { fs, platform, stderr } = runtime
  let warned = false
  return async (entry) => {
    try {
      await fs.mkdir(pathModule(platform).dirname(path), { mode: 0o700 })
      await fs.append(path, `${JSON.stringify(entry)}\n`, 0o600)
    } catch (error) {
      if (!warned) stderr.write(warning(path, error))
      warned = true
    }
  }
}

/** What keeps the notes of each write of a command (`ClientOptions`); undefined without a log. */
export function writeNotes(
  config: ResolvedConfig,
  runtime: Runtime,
): (() => NoteWrite) | undefined {
  const path = writeLogPath(runtime.env, runtime)
  if (path === undefined) return undefined
  const append = appender(path, runtime)
  const { profile, flavor } = config
  return () => {
    const id = hexOf(runtime.randomBytes(ID_BYTES))
    return ({ state, method, target, status, command, user }) => {
      const time = new Date(runtime.now()).toISOString()
      const request = { state, method, target, status, command }
      return append({ time, id, ...request, user, profile, flavor, version: VERSION })
    }
  }
}
