/**
 * Builds the standalone executable of pulse-cli for this platform: a copy of the Node.js
 * binary that runs this script, with the standalone bundle injected as single executable
 * application. Releases build it with Node.js 24 on one native runner per target.
 * Usage (from the repository root), writing build/bin/pulse-cli-<os>-<arch>[.exe]:
 *   pnpm --fail-if-no-match --filter @miragon/pulse-cli build:standalone
 *   pnpm --fail-if-no-match --filter @miragon/pulse-cli build:exe
 */

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { chmod, copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { inject } from "postject"
import {
  exeTarget,
  injectOptions,
  noExecutableReason,
  nodeLicenceOf,
  SEA_RESOURCE,
  seaConfig,
  sharedLibraries,
} from "./exe/sea.js"

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const BUNDLE = root("build/standalone/pulse-cli.cjs")
const WORK_DIR = root("build/sea")
const OUT_DIR = root("build/bin")
// Not in OUT_DIR: a release uploads every file of it that starts with the executable's name.
const LICENCE_DIR = root("build/node-license")

const run = (file: string, args: readonly string[]) => {
  execFileSync(file, args, { stdio: "inherit" })
}

// An Intel Mac stops here, before anything is built: an executable would stop in dyld.
const refusal = noExecutableReason(process.platform, process.arch)
if (refusal !== undefined) {
  console.error(refusal)
  process.exit(1)
}
if (!existsSync(BUNDLE)) {
  console.error(
    `${BUNDLE} does not exist. Run \`pnpm --fail-if-no-match --filter @miragon/pulse-cli build:standalone\` first.`,
  )
  process.exit(1)
}
const shared = sharedLibraries(process.config.variables)
if (shared.length > 0) {
  console.error(
    `${process.execPath} links shared libraries (${shared.join(", ")}), which a copy of it needs on every machine. Build with an official Node.js 24 (nodejs.org, nvm, fnm, Volta, setup-node).`,
  )
  process.exit(1)
}
const target = exeTarget(process.platform, process.arch)
const configFile = `${WORK_DIR}/sea-config.json`
const blob = `${WORK_DIR}/sea-prep.blob`
const binary = `${OUT_DIR}/${target.fileName}`
const licence = `${LICENCE_DIR}/${target.fileName}`
const nodeLicence = nodeLicenceOf(process.execPath, process.platform)

await rm(WORK_DIR, { recursive: true, force: true })
await mkdir(WORK_DIR, { recursive: true })
await mkdir(OUT_DIR, { recursive: true })
await writeFile(configFile, `${JSON.stringify(seaConfig(BUNDLE, blob), null, 2)}\n`)
run(process.execPath, ["--experimental-sea-config", configFile])

await rm(binary, { force: true })
await copyFile(process.execPath, binary)
await chmod(binary, 0o755)
if (target.macho) run("codesign", ["--remove-signature", binary])
await inject(binary, SEA_RESOURCE, await readFile(blob), injectOptions(target))
if (target.macho) run("codesign", ["--sign", "-", binary])

// The licence of the Node.js the executable embeds, kept with the build: its archive ships it as
// NODE_LICENSE (scripts/pack-binary.sh) and its release as pulse-cli-NODE_LICENSE
// (scripts/release-licenses.sh), whichever node a later step finds on the PATH.
await mkdir(LICENCE_DIR, { recursive: true })
await rm(licence, { force: true })
if (existsSync(nodeLicence)) await copyFile(nodeLicence, licence)
else {
  console.error(
    `${nodeLicence} does not exist: scripts/pack-binary.sh needs it named, and a release, which attaches it (scripts/release-licenses.sh), fails without it.`,
  )
}

const megabytes = ((await stat(binary)).size / 1024 / 1024).toFixed(1)
console.log(`Built ${binary} (${megabytes} MB, Node.js ${process.version})`)
