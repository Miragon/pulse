import { execFileSync } from "node:child_process"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { keptConfigHome } from "./config-home.mjs"

const EXTENSION = fileURLToPath(new URL("../../", import.meta.url))

export function openSandboxWindow(folder, profile) {
  execFileSync(
    "code",
    [
      `--user-data-dir=${join(tmpdir(), profile)}`,
      `--extensionDevelopmentPath=${EXTENSION}`,
      join(EXTENSION, folder),
    ],
    { stdio: "inherit", env: { ...process.env, ...keptConfigHome("pulse-sandbox-config") } },
  )
}
