import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, type MockInstance, test, vi } from "vitest"

interface LocalCluster {
  readonly container: (...args: string[]) => void
  readonly pullImage: (
    image: string,
    options?: { readonly attempts?: number; readonly pauseMs?: number },
  ) => Promise<void>
}

const LOCAL_CLUSTER = new URL("../scripts/local-cluster.mjs", import.meta.url).href
const IMAGE = "camunda/camunda:8.10.9"

const LOGGING_FLAKY_CONTAINER_TOOL = `#!/usr/bin/env node
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs")
const args = process.argv.slice(2)
if (args[0] === "--version") process.exit(0)
appendFileSync(process.env.FAKE_LOG, args.join(" ") + "\\n")
if (args[0] === "image") {
  if (process.env.FAKE_HOLDS === "1") process.exit(0)
  process.stderr.write("Error: No such image: " + args[2] + "\\n")
  process.exit(1)
}
if (args[0] === "pull") {
  const failed = Number(readFileSync(process.env.FAKE_COUNT, "utf8"))
  if (failed < Number(process.env.FAKE_FAILED_PULLS)) {
    writeFileSync(process.env.FAKE_COUNT, String(failed + 1))
    process.stderr.write("Error response from daemon: toomanyrequests: retry later\\n")
    process.exit(1)
  }
  process.exit(0)
}
process.stderr.write("docker: Error response from daemon: port is already allocated.\\n")
process.exit(125)
`

let folder = ""
let warnings: MockInstance<(...data: unknown[]) => void>

async function localCluster(): Promise<LocalCluster> {
  return (await import(LOCAL_CLUSTER)) as LocalCluster
}

function calls(): string[] {
  return readFileSync(join(folder, "log"), "utf8").trim().split("\n")
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "pulse-fake-container-"))
  const tool = join(folder, "fake-container")
  writeFileSync(tool, LOGGING_FLAKY_CONTAINER_TOOL)
  chmodSync(tool, 0o755)
  writeFileSync(join(folder, "log"), "")
  writeFileSync(join(folder, "count"), "0")
  vi.stubEnv("PULSE_CONTAINER_TOOL", tool)
  vi.stubEnv("FAKE_LOG", join(folder, "log"))
  vi.stubEnv("FAKE_COUNT", join(folder, "count"))
  vi.stubEnv("FAKE_FAILED_PULLS", "0")
  vi.stubEnv("FAKE_HOLDS", "0")
  warnings = vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(folder, { recursive: true, force: true })
})

describe("the local cluster's container commands", () => {
  test("say what the container tool wrote to stderr when one fails, so a CI log names the cause", async () => {
    const { container } = await localCluster()

    expect(() => {
      container("run", "-d", "--name", "pulse-c8-engine", IMAGE)
    }).toThrow(
      /fake-container run failed with exit code 125: docker: Error response from daemon: port is already allocated\.$/,
    )
  })

  test("pull an image the tool does not hold, and try again after a failed pull", async () => {
    vi.stubEnv("FAKE_FAILED_PULLS", "2")
    const { pullImage } = await localCluster()

    await pullImage(IMAGE, { attempts: 3, pauseMs: 0 })

    expect(calls()).toEqual([
      `image inspect ${IMAGE}`,
      ...Array.from({ length: 3 }, () => `pull ${IMAGE}`),
    ])
    expect(warnings).toHaveBeenCalledTimes(2)
    expect(warnings).toHaveBeenCalledWith(
      expect.stringMatching(
        /^Attempt 1 of 3 failed, the next in 0 s: .*pull camunda\/camunda:8\.10\.9 failed .*toomanyrequests/,
      ),
    )
  })

  test("give up after the last attempt and say why", async () => {
    vi.stubEnv("FAKE_FAILED_PULLS", "9")
    const { pullImage } = await localCluster()

    await expect(pullImage(IMAGE, { attempts: 2, pauseMs: 0 })).rejects.toThrow(
      /^All 2 attempts failed, the last: .*pull camunda\/camunda:8\.10\.9 failed with exit code 1: .*toomanyrequests: retry later$/,
    )
    expect(calls()).toHaveLength(3)
  })

  test("pull nothing when the tool holds the image already", async () => {
    vi.stubEnv("FAKE_HOLDS", "1")
    const { pullImage } = await localCluster()

    await pullImage(IMAGE, { attempts: 3, pauseMs: 0 })

    expect(calls()).toEqual([`image inspect ${IMAGE}`])
  })
})
