// @ts-check
import { existsSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * A Claude artifact's recorded call held to its tool as the Pulse MCP server's read-only golden
 * lists it, for scripts/artifact-tools.mjs: its arguments against the tool's input schema (and its
 * read-only mark and output schema, which the golden's tools carry as a server lists them), by
 * widget-shell's `toolCallFindings`, the rule a copy's own tests hold its recordings to
 * (`recordingFindings` of `./testing`), so the rule has one home. It is read from widget-shell's
 * built `./testing`, as a copy reads it from npm, so `pnpm build` runs first (CI's TypeScript job
 * and the minimum bar build before `pnpm test`); its findings name what its subset of JSON Schema
 * checks, since the root has no JSON Schema validator either. scripts/artifact-connector.mjs holds
 * the `connector` variant's recorded calls to its stand-in's listing by the same rule.
 */

/** widget-shell's built `./testing`. */
export const SHELL_TESTING = "packages/core/widget-shell/dist/testing/index.js"

/**
 * @typedef {{ toolCallFindings: (call: { arguments: unknown, result: unknown }, tool: unknown) => string[] }} ShellTesting
 * @typedef {{ module?: ShellTesting, error?: unknown }} LoadedShellTesting
 */

/**
 * widget-shell's built `./testing` at `file`: its module, or the error it failed to load with,
 * or neither where it is not built.
 * @param {string} file
 * @returns {Promise<LoadedShellTesting>}
 */
export async function loadShellTesting(file) {
  if (!existsSync(file)) return {}
  try {
    return { module: await import(pathToFileURL(file).href) }
  } catch (error) {
    return { error }
  }
}

/**
 * The module `loaded` holds; throws where it is not built (run `pnpm build`) or failed to load,
 * with the error it failed with, a broken build say, whose cause no rebuild advice hides.
 * @param {LoadedShellTesting} loaded
 * @param {string} [shown] the file's path in the message
 * @returns {ShellTesting}
 */
export function shellTestingOf({ module, error }, shown = SHELL_TESTING) {
  if (module !== undefined) return module
  if (error === undefined) throw new Error(`${shown} is missing: run pnpm build first`)
  const why = error instanceof Error ? error.message : String(error)
  throw new Error(`${shown} fails to load: ${why}`, { cause: error })
}

const shellTesting = await loadShellTesting(path.join(REPO_ROOT, SHELL_TESTING))

/**
 * A tool of the read-only golden as a recorded call is held to it: its input schema but the
 * profiles of `engine`'s enum, which are the golden world's and no copy's, its output schema and
 * its annotations as listed.
 * @param {{ name: string, inputSchema?: Record<string, any>, outputSchema?: unknown, annotations?: unknown }} tool
 */
export function listedOf({ name, inputSchema = {}, outputSchema, annotations }) {
  const { engine, ...properties } = inputSchema.properties ?? {}
  if (engine !== undefined) {
    const { enum: _profiles, ...any } = engine
    properties.engine = any
  }
  return {
    name,
    inputSchema: { ...inputSchema, properties },
    ...(outputSchema === undefined ? {} : { outputSchema }),
    annotations,
  }
}

/**
 * What a recorded `call` breaks of its tool as a server lists it (`listed`: listedOf's of the
 * golden, or the template's stand-in's), one line each to read after the tool's name; none for a
 * tool the listing leaves out. A planted call may hold no answer: its arguments are what the rule
 * holds of it then. Throws where widget-shell is not built or its build fails to load.
 */
export function listedCallFindings(call, listed) {
  if (listed === undefined) return []
  return shellTestingOf(shellTesting).toolCallFindings(
    { arguments: call.arguments, result: call.result ?? {} },
    listed,
  )
}
