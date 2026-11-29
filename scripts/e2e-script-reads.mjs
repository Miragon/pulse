// @ts-check
/**
 * What a CI job of Pulse for VS Code's e2e reads, for the scope tests of its suites
 * (ci-scopes.vscode-camunda7.test.mjs, ci-scopes.vscode-camunda8.test.mjs): the walk starts at the
 * package scripts the job's steps run (`pnpm … --filter <package> run <script>`), follows the
 * scripts those run with node, what they import and what they read, and names the packages the
 * extension bundles (apps/vscode's workspace dependencies, transitively).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { withDependents } from "./ci-scopes.mjs"

/** @typedef {{ dir: string, manifest: any }} WorkspacePackage */
/** @typedef {{ root: string, packages: WorkspacePackage[] }} Workspace */

const URL_BASE = /const (\w+) = new URL\("([^"]+\/)", import\.meta\.url\)/g
const URL_READ = /new URL\(\s*["`]([^"`]+)["`],\s*(import\.meta\.url|\w+)\)/g
const CWD_READ = /\bresolve\("([^"]+)"\)/g
const PLACEHOLDER = /\$\{[^}]+\}/
const IMPORT = /^import\b[\s\S]*?\bfrom\s+"([^"]+)"/gm
const escapeRegExp = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** @param {Workspace} workspace @param {string} file */
const isFile = ({ root }, file) =>
  existsSync(path.join(root, file)) && statSync(path.join(root, file)).isFile()

/** @param {Workspace} workspace @param {string} name */
const packageNamed = ({ packages }, name) => packages.find(({ manifest }) => manifest.name === name)

/** @param {Workspace} workspace @param {string} file */
const ownerDir = ({ packages }, file) =>
  packages.find(({ dir }) => file.startsWith(`${dir}/`))?.dir ?? path.dirname(file)

/** Every file under `dir`, as repository paths. @param {Workspace} workspace @param {string} dir */
const filesUnder = (workspace, dir) =>
  readdirSync(path.join(workspace.root, dir), { recursive: true, encoding: "utf8" })
    .map((name) => path.join(dir, name))
    .filter((file) => isFile(workspace, file))
    .sort()

/**
 * A file name with a `${…}` in it, as every file of its folder it can name.
 * @param {Workspace} workspace
 * @param {string} target
 */
function filesNamedBy({ root }, target) {
  const parts = path.basename(target).split(PLACEHOLDER).map(escapeRegExp)
  const names = new RegExp(`^${parts.join("[\\w-]+")}$`)
  const dir = path.dirname(target)
  return readdirSync(path.join(root, dir))
    .filter((name) => names.test(name))
    .map((name) => path.join(dir, name))
}

/**
 * The package scripts the steps `runs` run, each with its package's folder.
 * @param {Workspace} workspace
 * @param {string} runs
 */
export function jobScripts(workspace, runs) {
  return [...runs.matchAll(/--filter (\S+) run ([\w:]+)/g)].map(([, name, script]) => {
    const owner = packageNamed(workspace, String(name))
    if (owner === undefined) throw new Error(`a step runs a script of ${name}, no package`)
    return { dir: owner.dir, command: String(owner.manifest.scripts[String(script)]) }
  })
}

/** The files a package script runs with node. @param {{ dir: string, command: string }} script */
const nodeFiles = ({ dir, command }) =>
  [...command.matchAll(/\bnode (\S+\.mjs)\b/g)].map(([, file]) => path.join(dir, String(file)))

/**
 * What a script reads through `new URL("…", import.meta.url)` or a base such a URL names.
 * @param {Workspace} workspace
 * @param {string} file
 * @param {string} source
 */
function urlReads(workspace, file, source) {
  const bases = new Map([["import.meta.url", path.dirname(file)]])
  for (const [, name, folder] of source.matchAll(URL_BASE)) {
    bases.set(String(name), path.join(path.dirname(file), String(folder)))
  }
  return [...source.matchAll(URL_READ)].flatMap(([, quoted, base]) => {
    const from = bases.get(String(base))
    if (from === undefined || String(quoted).endsWith("/")) return []
    const target = path.join(from, String(quoted))
    return PLACEHOLDER.test(String(quoted)) ? filesNamedBy(workspace, target) : [target]
  })
}

/**
 * What a script reads through `resolve("…")` from its package's folder, where pnpm runs its
 * scripts: a file, or every file of a folder other than the package's own.
 * @param {Workspace} workspace
 * @param {string} file
 * @param {string} source
 */
function cwdReads(workspace, file, source) {
  const packageDir = ownerDir(workspace, file)
  return [...source.matchAll(CWD_READ)].flatMap(([, quoted]) => {
    const target = path.join(packageDir, String(quoted))
    if (isFile(workspace, target)) return [target]
    const folder = target !== packageDir && existsSync(path.join(workspace.root, target))
    return folder ? filesUnder(workspace, target) : []
  })
}

/**
 * A workspace import's file: its export's target, a build mapped onto its source.
 * @param {Workspace} workspace
 * @param {string} specifier
 */
function workspaceSource(workspace, specifier) {
  const match = /^(@miragon\/pulse-[\w-]+)(\/.*)?$/.exec(specifier)
  const owner = match && packageNamed(workspace, String(match[1]))
  if (!owner || !match) return undefined
  const exported = owner.manifest.exports?.[`.${match[2] ?? ""}`]
  const target = typeof exported === "string" ? exported : exported?.import
  return path.join(owner.dir, target.replace(/^\.\/dist\//, "./src/").replace(/\.js$/, ".ts"))
}

/**
 * The files a script imports: relative ones and the sources of workspace packages.
 * @param {Workspace} workspace
 * @param {string} file
 * @param {string} source
 * @returns {string[]}
 */
function importsOf(workspace, file, source) {
  return [...source.matchAll(IMPORT)].flatMap(([, specifier]) => {
    const named = String(specifier)
    const resolved = named.startsWith(".")
      ? path.join(path.dirname(file), named)
      : workspaceSource(workspace, named)
    return resolved === undefined ? [] : [resolved]
  })
}

/**
 * The scripts the steps `runs` run, walked through their imports and reads.
 * @param {Workspace} workspace
 * @param {string} runs
 */
export function scriptReads(workspace, runs) {
  const seen = new Set()
  const queue = jobScripts(workspace, runs).flatMap(nodeFiles)
  while (queue.length > 0) {
    const file = /** @type {string} */ (queue.pop())
    if (seen.has(file)) continue
    seen.add(file)
    if (!file.endsWith(".mjs")) continue
    const source = readFileSync(path.join(workspace.root, file), "utf8")
    queue.push(
      ...importsOf(workspace, file, source),
      ...urlReads(workspace, file, source),
      ...cwdReads(workspace, file, source),
    )
  }
  return [...seen].sort()
}

/**
 * The manifests of the packages `app` bundles: its workspace dependencies, transitively.
 * @param {Workspace} workspace
 * @param {string} app
 */
export function bundledPackages({ packages }, app) {
  return packages
    .filter(({ dir }) => dir !== app && withDependents([dir], packages).has(app))
    .map(({ dir }) => `${dir}/package.json`)
    .sort()
}
