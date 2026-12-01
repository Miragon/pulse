// @ts-check
/**
 * A package's declarations as its build emits them, written to memory instead of dist/, for the
 * kit surface's reader (K1 of #768, scripts/kit-surface-reader.mjs): a package's golden test reads
 * what its sources declare now, so a run that never built the package (`pnpm test:one`, a watch,
 * a bare `vitest run`) cannot pass on its last build.
 *
 * Each `tsc` of the package's `build` script emits with its config (`-p`, or tsconfig.json) and
 * every file of it, as the build does: the order of a union the emitter infers follows the
 * program's files, so another set of files could print the same type in another order.
 */
import path from "node:path"
import ts from "typescript"

/**
 * The configs the package's `build` script hands to tsc, in their order.
 * @param {{ name?: string, scripts?: Record<string, string> }} manifest
 * @returns {string[]}
 */
export function buildConfigsOf(manifest) {
  const runs = [...(manifest.scripts?.build ?? "").matchAll(/(?:^|&&|;|\|\|)\s*tsc\b([^&;|]*)/g)]
  if (runs.length === 0)
    throw new Error(
      `the build of ${manifest.name} runs no tsc, so the kit's reader cannot emit its declarations`,
    )
  return runs.map(
    ([, args]) => /(?:^|\s)(?:-p|--project)\s+(\S+)/.exec(args ?? "")?.[1] ?? "tsconfig.json",
  )
}

/**
 * A config as tsc reads it, or an error that names it.
 * @param {string} file
 */
function parseConfig(file) {
  const host = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (/** @type {ts.Diagnostic} */ diagnostic) => {
      throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`)
    },
  }
  const parsed = ts.getParsedCommandLineOfConfigFile(file, undefined, host)
  const [error] = parsed?.errors ?? []
  if (parsed === undefined || error !== undefined)
    throw new Error(
      `${file}: ${error ? ts.flattenDiagnosticMessageText(error.messageText, " ") : "unreadable"}`,
    )
  return parsed
}

/**
 * Every declaration file the build of the package at `packageDir` writes, by absolute path, with
 * its text; a later config's file wins over an earlier one's, as on disk.
 * @param {string} packageDir
 * @param {{ name?: string, scripts?: Record<string, string> }} manifest
 * @returns {Map<string, string>}
 */
export function emitDeclarations(packageDir, manifest) {
  const written = new Map()
  for (const config of buildConfigsOf(manifest)) {
    const parsed = parseConfig(path.resolve(packageDir, config))
    const options = {
      ...parsed.options,
      noEmit: false,
      declaration: true,
      emitDeclarationOnly: true,
      declarationMap: false,
    }
    const program = ts.createProgram({ rootNames: parsed.fileNames, options })
    const { emitSkipped } = program.emit(undefined, (file, text) => {
      if (file.endsWith(".d.ts")) written.set(path.resolve(file), text)
    })
    if (emitSkipped) throw new Error(`${config} of ${manifest.name} emitted no declarations`)
  }
  return written
}

/**
 * A compiler host that reads the files under `dist` from `written` alone, so a file a last build
 * left there is never read, and every other file from disk.
 * @param {ts.CompilerOptions} options
 * @param {string} dist
 * @param {ReadonlyMap<string, string>} written
 */
export function hostOver(options, dist, written) {
  const host = ts.createCompilerHost(options)
  const inDist = (/** @type {string} */ file) => {
    const relative = path.relative(dist, path.resolve(file))
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))
  }
  const { fileExists, readFile, directoryExists } = host
  host.fileExists = (file) => (inDist(file) ? written.has(path.resolve(file)) : fileExists(file))
  host.readFile = (file) => (inDist(file) ? written.get(path.resolve(file)) : readFile(file))
  host.directoryExists = (dir) => {
    if (!inDist(dir)) return directoryExists?.(dir) ?? true
    const prefix = `${path.resolve(dir)}${path.sep}`
    return [...written.keys()].some((file) => file.startsWith(prefix))
  }
  return host
}
