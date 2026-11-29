import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { afterEach, describe, expect, test, vi } from "vitest"
import { APP_ROOT } from "./support/files.js"

interface Containers {
  readonly containerTool: () => string
}

const CONTAINERS = pathToFileURL(join(APP_ROOT, "scripts/support/containers.mjs")).href

async function containerTool(): Promise<string> {
  const loaded = (await import(CONTAINERS)) as Containers
  return loaded.containerTool()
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
