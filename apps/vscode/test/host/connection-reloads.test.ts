import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import {
  ConnectionBuilder,
  CredentialStore,
  type DiscoveredTargets,
  type EngineFactories,
  UserConfigLocation,
  WriteAudit,
} from "@miragon/pulse-runtime-view/host-kit"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  ConnectionRegistry,
  type ReloadLog,
} from "../../src/host/connections/connection-registry.js"
import { ConnectionWatcher } from "../../src/host/connections/connection-watcher.js"
import type { TargetDiscovery } from "../../src/host/connections/target-discovery.js"
import { VSCODE_WRITES_WORDING } from "../../src/host/connections/writes-wording.js"
import { LOCAL_TARGET } from "./support/local-target.js"

const fake = vi.hoisted(() => ({ fileEvents: [] as (() => void)[] }))

vi.mock("vscode", async () => {
  const { EventEmitter, Disposable, Uri } = await import("./support/vscode-fake.js")
  const quiet = () => ({ dispose: () => undefined })
  return {
    EventEmitter,
    Disposable,
    Uri,
    RelativePattern: class {
      constructor(readonly pattern: string) {}
    },
    workspace: {
      createFileSystemWatcher: () => ({
        onDidChange: (listener: () => void) => {
          fake.fileEvents.push(listener)
          return quiet()
        },
        onDidCreate: quiet,
        onDidDelete: quiet,
        dispose: () => undefined,
      }),
      onDidSaveTextDocument: quiet,
      onDidChangeConfiguration: quiet,
      getConfiguration: () => ({ inspect: () => undefined }),
    },
  }
})

class FakeEngines implements EngineFactories {
  runtime(): ProcessRuntime {
    return new FakeEngine(FakeWorld.seed().state)
  }

  commands(): undefined {
    return undefined
  }

  canWrite(): boolean {
    return false
  }

  webUi(): undefined {
    return undefined
  }

  cli(): undefined {
    return undefined
  }
}

class SlowDiscovery {
  names = ["shop-dev"]
  reads = 0
  readonly pending: { readonly answer: () => void }[] = []

  discover(): Promise<DiscoveredTargets> {
    const names = this.names
    this.reads += 1
    return new Promise((resolve) => {
      this.pending.push({
        answer: () => {
          resolve({ targets: names.map((name) => ({ ...LOCAL_TARGET, name })), problems: [] })
        },
      })
    })
  }

  async answerNewestFirst(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1) {
      this.pending.pop()?.answer()
      await vi.advanceTimersByTimeAsync(0)
    }
  }
}

function registryOver(
  discovery: Pick<TargetDiscovery, "discover">,
  log: ReloadLog = { error: () => undefined },
): ConnectionRegistry {
  return new ConnectionRegistry(
    { get: () => undefined, update: () => Promise.resolve() } as never,
    new CredentialStore({ get: () => Promise.resolve(undefined), store: () => Promise.resolve() }),
    {
      builder: new ConnectionBuilder(
        new FakeEngines(),
        new WriteAudit({ info: () => undefined }),
        VSCODE_WRITES_WORDING,
      ),
      discovery: discovery as TargetDiscovery,
    },
    log,
  )
}

function watching(registry: ConnectionRegistry): ConnectionWatcher {
  return new ConnectionWatcher(
    registry,
    new UserConfigLocation({ PULSE_CLI_CONFIG: "ci.json" }, "/home/dev", "linux"),
  )
}

function names(registry: ConnectionRegistry): string[] {
  return registry.all().map((connection) => connection.target.name)
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.fileEvents.length = 0
})

afterEach(() => {
  vi.useRealTimers()
})

describe("the reloads of Pulse for VS Code's engines", () => {
  test("never let an older load overwrite the engines of a newer one", async () => {
    const discovery = new SlowDiscovery()
    const registry = registryOver(discovery)
    const changed = vi.fn()
    registry.onDidChange(changed)

    const before = registry.reload()
    discovery.names = ["shop-test"]
    const after = registry.reload()
    await discovery.answerNewestFirst()
    await Promise.all([before, after])

    expect(names(registry)).toEqual(["shop-test"])
    expect(changed).toHaveBeenCalledOnce()
  })

  test("load once for a burst of file events, after they rest", async () => {
    const discovery = new SlowDiscovery()
    const registry = registryOver(discovery)
    const watcher = watching(registry)
    const [projectFiles] = fake.fileEvents

    projectFiles?.()
    projectFiles?.()
    await vi.advanceTimersByTimeAsync(100)
    projectFiles?.()
    expect(discovery.pending).toEqual([])
    await vi.advanceTimersByTimeAsync(300)
    await discovery.answerNewestFirst()

    expect(names(registry)).toEqual(["shop-dev"])
    expect(discovery.reads).toBe(1)
    watcher.dispose()
    registry.dispose()
  })

  test("say in the Pulse output that a reload a file event asked for failed", async () => {
    const errors: string[] = []
    const registry = registryOver(
      { discover: () => Promise.reject(new Error("the secret storage is locked")) },
      {
        error: (line) => {
          errors.push(String(line))
        },
      },
    )
    const watcher = watching(registry)
    const [projectFiles] = fake.fileEvents

    projectFiles?.()
    await vi.advanceTimersByTimeAsync(300)

    expect(errors).toEqual(["reload failed: Error: the secret storage is locked"])
    watcher.dispose()
    registry.dispose()
  })
})
