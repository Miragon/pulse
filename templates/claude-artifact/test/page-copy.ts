import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

/**
 * The template's folder, whose sources a copy takes. A path, not a URL: under happy-dom a module's
 * URL is no file URL, and a page's test makes copies too.
 */
export const ROOT = path.join(import.meta.dirname, "..")

const copies: string[] = []

/**
 * A copy of the page's sources in a temporary folder: `parts` of the template's, folders or files,
 * and the template's node_modules. A test changes, builds or records in it, so nothing it writes
 * lands in the template; {@link removeCopies} removes every copy made.
 */
export function copyOfPage(parts: readonly string[] = ["scripts", "src", "fixtures"]): string {
  const dir = mkdtempSync(path.join(tmpdir(), "page-copy-"))
  copies.push(dir)
  for (const part of parts) {
    cpSync(path.join(ROOT, part), path.join(dir, part), { recursive: true })
  }
  symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "dir")
  return dir
}

/** Removes every copy {@link copyOfPage} made. */
export function removeCopies(): void {
  for (const dir of copies.splice(0)) rmSync(dir, { recursive: true, force: true })
}
