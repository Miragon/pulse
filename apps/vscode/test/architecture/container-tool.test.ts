import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { afterEach, describe, expect, type MockInstance, test, vi } from "vitest"
import { APP_ROOT } from "./support/files.js"

interface Containers {
  readonly containerTool: () => string
  readonly startContainer: (
    container: { readonly name: string; readonly image: string; readonly port: number },
    pull: { readonly attempts: number; readonly pauseMs: number },
  ) => Promise<void>
}

const CONTAINERS = pathToFileURL(join(APP_ROOT, "scripts/support/containers.mjs")).href

const IMAGE = "operaton/operaton:latest"

const FLAKY_CONTAINER_TOOL = `#!/usr/bin/env node
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs")
const args = process.argv.slice(2)
if (args[0] === "--version") process.exit(0)
appendFileSync(process.env.FAKE_LOG, args.join(" ") + "\\n")
if (args[0] === "rm") process.exit(0)
if (args[0] === "pull") {
  if (readFileSync(process.env.FAKE_COUNT, "utf8") !== "0") process.exit(0)
  writeFileSync(process.env.FAKE_COUNT, "1")
}
process.stderr.write("Error response from daemon: " + args[0] + " refused\\n")
process.exit(args[0] === "run" ? 125 : 1)
`

async function containers(): Promise<Containers> {
  return (await import(CONTAINERS)) as Containers
}

async function containerTool(): Promise<string> {
  return (await containers()).containerTool()
}

interface FakeTool {
  readonly folder: string
  readonly calls: () => string[]
  readonly warnings: MockInstance<(...data: unknown[]) => void>
}

function fakeTool(): FakeTool {
  const folder = mkdtempSync(join(tmpdir(), "pulse-fake-container-"))
  writeFileSync(join(folder, "fake-container"), FLAKY_CONTAINER_TOOL)
  chmodSync(join(folder, "fake-container"), 0o755)
  writeFileSync(join(folder, "log"), "")
  writeFileSync(join(folder, "count"), "0")
  vi.stubEnv("PULSE_CONTAINER_TOOL", join(folder, "fake-container"))
  vi.stubEnv("FAKE_LOG", join(folder, "log"))
  vi.stubEnv("FAKE_COUNT", join(folder, "count"))
  return {
    folder,
    calls: () => readFileSync(join(folder, "log"), "utf8").trim().split("\n"),
    warnings: vi.spyOn(console, "warn").mockImplementation(() => undefined),
  }
}

describe("the container tool engine:up and the suites in Docker start", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("is the one PULSE_CONTAINER_TOOL names, so CI takes Docker on a runner that has Podman too", async () => {
    vi.stubEnv("PULSE_CONTAINER_TOOL", "node")

    expect(await containerTool()).toBe("node")
  })

  test("fails when PULSE_CONTAINER_TOOL names one that is not installed, never falling back", async () => {
    vi.stubEnv("PULSE_CONTAINER_TOOL", "pulse-no-such-tool")

    await expect(containerTool()).rejects.toThrow(
      "PULSE_CONTAINER_TOOL names pulse-no-such-tool, which is not installed.",
    )
  })
})

describe("an engine container engine:up and the e2e start", () => {
  const folders: string[] = []

  afterEach(() => {
    vi.unstubAllEnvs()
    for (const folder of folders.splice(0)) {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  test("is pulled again after a failed pull, and a failed run says what the tool wrote to stderr", async () => {
    const tool = fakeTool()
    folders.push(tool.folder)
    const { startContainer } = await containers()

    await expect(
      startContainer(
        { name: "pulse-e2e-engine", image: IMAGE, port: 18080 },
        { attempts: 2, pauseMs: 0 },
      ),
    ).rejects.toThrow(
      /fake-container run failed with exit code 125: Error response from daemon: run refused$/,
    )
    expect(tool.calls()).toEqual([
      "rm -f pulse-e2e-engine",
      `image inspect ${IMAGE}`,
      `pull ${IMAGE}`,
      `pull ${IMAGE}`,
      `run -d --name pulse-e2e-engine -p 18080:8080 ${IMAGE}`,
    ])
    expect(tool.warnings).toHaveBeenCalledWith(
      expect.stringMatching(
        /^Attempt 1 of 2 failed, the next in 0 s: .*pull operaton\/operaton:latest failed with exit code 1/,
      ),
    )
  })
})
