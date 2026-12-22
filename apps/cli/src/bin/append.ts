/** The append of the Runtime's file system on Node.js, which the log of writes goes out by. */

import { constants, type FileHandle, open } from "node:fs/promises"

/**
 * At the end wherever it is by then (O_APPEND), creating the file; open for reading too, since
 * `append` looks at the last byte first. O_NONBLOCK never waits for a pipe's other end; Windows,
 * which lacks it, adds nothing here.
 */
const FLAGS = constants.O_RDWR | constants.O_APPEND | constants.O_CREAT | constants.O_NONBLOCK

/** The permissions of the group and of everyone else. */
const OTHERS = 0o077

/**
 * Fails for anything but a file, and makes a file others can read private before the first byte:
 * on a file of another user that fails too, so nothing is written there (as `writeInPlace` of
 * node-runtime.ts). Windows has no such permissions to compare. Returns the file's size.
 */
async function checkPrivate(file: FileHandle, mode: number): Promise<number> {
  const info = await file.stat()
  if (!info.isFile()) throw new Error("not a regular file")
  if (process.platform !== "win32" && (info.mode & OTHERS) !== 0) await file.chmod(mode)
  return info.size
}

/** Whether the file's last line lacks its end: a full disk cut it, or another program wrote it. */
async function isCut(file: FileHandle, size: number): Promise<boolean> {
  if (size === 0) return false
  const { bytesRead, buffer } = await file.read(Buffer.alloc(1), 0, 1, size - 1)
  return bytesRead === 1 && buffer.toString("latin1") !== "\n"
}

/**
 * Appends the lines `data` in one write, on a line of their own also after a cut one; a symbolic
 * link is followed, as for the config file.
 */
export async function append(path: string, data: string, mode: number): Promise<void> {
  const file = await open(path, FLAGS, mode)
  try {
    // Looked at twice: a line that another run is writing just then looks cut at first.
    const cut =
      (await isCut(file, await checkPrivate(file, mode))) &&
      (await isCut(file, (await file.stat()).size))
    await file.appendFile(cut ? `\n${data}` : data)
  } finally {
    await file.close()
  }
}
