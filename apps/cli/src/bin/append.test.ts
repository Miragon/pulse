/** The append of the log of writes on real files: whole lines, a private file, never a pipe. */

import { execFile } from "node:child_process"
import { chmod, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createNodeRuntime } from "./node-runtime.js"

describe("createNodeRuntime().fs.append", () => {
  let dir = ""
  const { fs } = createNodeRuntime()
  const append = (path: string, data: string) => fs.append(path, data, 0o600)

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "pulse-cli-append-"))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it("creates the file and keeps every line of parallel appends whole", async () => {
    const path = join(dir, "writes.jsonl")
    const lines = Array.from({ length: 200 }, (_, index) => `${index}:${"x".repeat(index * 20)}`)
    await Promise.all(lines.map((line) => append(path, `${line}\n`)))
    const written = (await readFile(path, "utf8")).split("\n")
    expect(written.pop()).toBe("")
    expect(written.sort()).toEqual([...lines].sort())
  })

  it("starts a line of its own after one a full disk cut, so every later line reads", async () => {
    const path = join(dir, "cut.jsonl")
    await writeFile(path, '{"id":"a"}\n{"id":"b')
    await append(path, '{"id":"c"}\n')
    await append(path, '{"id":"d"}\n')
    expect(await readFile(path, "utf8")).toBe('{"id":"a"}\n{"id":"b\n{"id":"c"}\n{"id":"d"}\n')
  })

  it("fails on a directory and in a missing one", async () => {
    await mkdir(join(dir, "taken"))
    await expect(append(join(dir, "taken"), "x\n")).rejects.toThrow()
    await expect(append(join(dir, "missing", "a"), "x\n")).rejects.toMatchObject({
      code: "ENOENT",
    })
  })

  describe.skipIf(process.platform === "win32")("on a system with owners and pipes", () => {
    const modeOf = async (path: string) => (await stat(path)).mode & 0o777

    it("keeps a new file private, and makes one others could read private first", async () => {
      const path = join(dir, "new.jsonl")
      await append(path, "a\n")
      expect(await modeOf(path)).toBe(0o600)
      await chmod(path, 0o644)
      await append(path, "b\n")
      expect(await modeOf(path)).toBe(0o600)
      expect(await readFile(path, "utf8")).toBe("a\nb\n")
    })

    it("follows a symbolic link to the file it names, as the config file's writer does", async () => {
      const target = join(dir, "elsewhere.jsonl")
      await writeFile(target, "a\n")
      await symlink(target, join(dir, "link.jsonl"))
      await append(join(dir, "link.jsonl"), "b\n")
      expect(await readFile(target, "utf8")).toBe("a\nb\n")
    })

    it("refuses a pipe at once instead of waiting for its reader", async () => {
      const pipe = join(dir, "pipe")
      await promisify(execFile)("mkfifo", [pipe])
      await expect(append(pipe, "x\n")).rejects.toThrow("not a regular file")
      await expect(append("/dev/null", "x\n")).rejects.toThrow("not a regular file")
    })
  })
})
