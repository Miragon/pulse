import { afterEach, describe, expect, test, vi } from "vitest"
import { WriteAudit } from "@miragon/pulse-runtime-view/host-kit"
import { EngineRegistry } from "../src/worker/engine-registry.js"
import { OrcaSettings } from "../src/worker/orca-settings.js"
import { OrcaWorkspaces } from "../src/worker/orca-workspaces.js"
import { WorkerHarness } from "./worker-harness.js"

async function registryReading() {
  const worker = await WorkerHarness.withProject()
  const api = worker.orca.api()
  const settings = new OrcaSettings(api)
  const reads = vi.spyOn(settings, "projectFile")
  const registry = new EngineRegistry(api, settings, new OrcaWorkspaces(api), {
    audit: new WriteAudit({ info: () => undefined }),
    engines: worker.adapter.root().engines,
  })
  return { registry, reads }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("the reloads of Pulse for Orca's engines", () => {
  test("asked while one runs load once more, for the newest request, by the host kit's rule", async () => {
    const { registry, reads } = await registryReading()
    const changed = vi.fn()
    registry.onDidChange(changed)

    await Promise.all([registry.reload(), registry.reload(), registry.reload()])

    expect(reads).toHaveBeenCalledTimes(2)
    expect(changed).toHaveBeenCalledOnce()
    expect(registry.all().map((connection) => connection.target.name)).toContain("shop-dev")
    registry.dispose()
  })

  test("coalesce a burst of triggers into one load once they rest", async () => {
    vi.useFakeTimers()
    const { registry, reads } = await registryReading()

    registry.reloadSoon()
    registry.reloadSoon()
    await vi.advanceTimersByTimeAsync(299)
    expect(reads).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await vi.waitFor(() => {
      expect(registry.all()).not.toEqual([])
    })

    expect(reads).toHaveBeenCalledOnce()
    registry.dispose()
  })
})
