#!/usr/bin/env node
// @ts-check
/**
 * ESLint over the config files no package's lint reaches: the standalone ones typescript-eslint's
 * default project types (DEFAULT_PROJECT_FILES in eslint.config.mjs), and every other code file at
 * a workspace package's root that its own `lint` script does not name (unlintedRootFiles: the
 * editor trees' and the adapters' vitest configs, which their package's tsconfig types, F106 of
 * #688). Every package lints its source dirs, so nothing else in `pnpm lint` reaches them and the
 * pre-commit hook would be their only linter: an error in one would surface on someone's unrelated
 * commit.
 *
 * Runs as `pnpm lint:configs` (chained into the root `pnpm lint`, after `turbo run lint`: typed
 * linting needs the workspace packages' built types). Run alone before a build, it names the types
 * that are missing and says to build first.
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { ESLint } from "eslint"
import picomatch from "picomatch"
import { DEFAULT_PROJECT_FILES } from "../eslint.config.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

/** `from "x"` and a bare `import "x"`, the import forms a config file uses. */
const IMPORT_SPECIFIER = /\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g

/** The package a bare specifier names: `@scope/name` or `name`, without the subpath. */
const packageOf = (specifier) =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/")

/** The types file a package.json exports for `subpath` (`.` or `./server`), if it names one. */
function typesFor(manifest, subpath) {
  const { exports } = manifest
  if (exports === undefined) return subpath === "." ? manifest.types : undefined
  const entry =
    typeof exports === "string" ? (subpath === "." ? exports : undefined) : exports[subpath]
  return typeof entry === "string" ? entry : entry?.types
}

/**
 * Every import of a workspace package in `files`, with the types file (repo-relative) its
 * package.json exports for it. Typed linting reads a workspace package through those types, which
 * `pnpm build` writes; without them it reports the import as an error-typed value (no-unsafe-*)
 * and never says that a build is missing.
 */
export function workspaceTypeImports(root, files, workspace = readWorkspace(root)) {
  const packages = new Map(workspace.map((pkg) => [pkg.manifest.name, pkg]))
  const imports = []
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8")
    for (const [, from, bare] of source.matchAll(IMPORT_SPECIFIER)) {
      const specifier = from ?? bare
      const pkg = packages.get(packageOf(specifier))
      if (!pkg) continue
      const types = typesFor(pkg.manifest, `.${specifier.slice(pkg.manifest.name.length)}`)
      if (types) imports.push({ file, specifier, types: path.posix.join(pkg.dir, types) })
    }
  }
  return imports
}

/** The imports among `imports` whose types file is not on disk, one line each, or none. */
export const unbuiltTypes = (root, imports) =>
  imports
    .filter(({ types }) => !fs.existsSync(path.join(root, types)))
    .map(({ file, specifier, types }) => `${file} imports ${specifier}: ${types} is not built`)

/** A code file at a package's root: a tool's config, the package's dependency rules. */
const ROOT_CODE = /^[^/]+\.[cm]?[jt]s$/
/** What Vite writes beside a config it bundles, for the time of a build. */
const VITE_TEMPORARY = /\.timestamp-/

/** The files and globs a package's `lint` script names, its flags aside. */
const lintArguments = (script) =>
  script
    .trim()
    .split(/\s+/)
    .slice(1)
    .filter((argument) => !argument.startsWith("-"))

/**
 * The code files at the root of each workspace package that its `lint` script names neither by
 * path nor by a glob (`*.config.ts`, `.dependency-cruiser.cjs`), sorted: read from the tree, so a
 * config a package gains is linted from the day it lands.
 */
export function unlintedRootFiles(root, workspace = readWorkspace(root)) {
  return workspace
    .flatMap(({ dir, manifest }) => {
      const named = lintArguments(manifest.scripts?.lint ?? "").map((argument) =>
        picomatch(argument, { dot: true }),
      )
      return fs
        .readdirSync(path.join(root, dir), { withFileTypes: true })
        .filter((entry) => entry.isFile() && ROOT_CODE.test(entry.name))
        .filter((entry) => !VITE_TEMPORARY.test(entry.name))
        .filter((entry) => !named.some((matches) => matches(entry.name)))
        .map((entry) => `${dir}/${entry.name}`)
    })
    .sort()
}

/** What lint:configs lints: DEFAULT_PROJECT_FILES, then the root files no package lint names. */
export const configFiles = (root) => [
  ...new Set([...DEFAULT_PROJECT_FILES, ...unlintedRootFiles(root)]),
]

/**
 * ESLint's report over `files`, and whether it is clean. A warning is not clean: an ignored file
 * comes back as one, with no error, and would drop out of the gate unnoticed. No file fails too, a
 * gate over nothing would stay green.
 */
export async function lintConfigs(files, eslint) {
  if (files.length === 0) {
    return { clean: false, report: "lint:configs: no config files to lint" }
  }
  const results = await eslint.lintFiles(files)
  const formatter = await eslint.loadFormatter("stylish")
  return {
    clean: results.every((result) => result.errorCount + result.warningCount === 0),
    report: await formatter.format(results),
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) {
  const files = configFiles(repoRoot)
  const unbuilt = unbuiltTypes(repoRoot, workspaceTypeImports(repoRoot, files))
  if (unbuilt.length > 0) {
    console.error(
      `lint:configs lints with the workspace packages' built types, and these are missing:\n` +
        unbuilt.map((line) => `  ${line}\n`).join("") +
        "Run pnpm build first.",
    )
    process.exit(1)
  }
  const eslint = new ESLint({ cwd: repoRoot })
  const { clean, report } = await lintConfigs(files, eslint)
  if (!clean) {
    console.error(report)
    process.exit(1)
  }
  console.log(`Config files: ESLint is clean over all ${files.length}.`)
}
