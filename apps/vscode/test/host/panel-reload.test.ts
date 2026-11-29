import { BpmnProcessId } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { DiagramCache } from "@miragon/pulse-runtime-view/core"
import type { Connection } from "@miragon/pulse-runtime-view/host-kit"
import type { PanelState } from "@miragon/pulse-runtime-view/protocol"
import { afterEach, describe, expect, test, vi } from "vitest"
import type * as vscode from "vscode"
import { LiveWiring } from "../../src/host/live/live-wiring.js"
import { WindowAttention } from "../../src/host/live/window-attention.js"
import { PanelManager } from "../../src/host/panels/panel-manager.js"
import type { PanelHost } from "../../src/host/panels/vscode-panel-effects.js"
import { ConnectionLive } from "./support/connection-live.js"
import { FakeRegistry } from "./support/fake-registry.js"
import { LOCAL_TARGET } from "./support/local-target.js"
import { Uri } from "./support/vscode-fake.js"

const shown = vi.hoisted(() => ({
  panels: [] as {
    readonly posted: unknown[]
    disposed: boolean
    visible: boolean
    send(message: unknown): void
  }[],
}))

vi.mock("vscode", async () => {
  const fake = await import("./support/vscode-fake.js")
  const createWebviewPanel = () => {
    const received: ((message: unknown) => void)[] = []
    const panel = {
      title: "",
      visible: true,
      active: true,
      disposed: false,
      posted: [] as unknown[],
      webview: {
        html: "",
        cspSource: "vscode-resource:",
        asWebviewUri: (uri: unknown) => uri,
        postMessage: (message: unknown) => {
          panel.posted.push(message)
          return Promise.resolve(true)
        },
        onDidReceiveMessage: (listener: (message: unknown) => void) => {
          received.push(listener)
          return { dispose: () => undefined }
        },
      },
      send: (message: unknown) => {
        for (const listener of received) {
          listener(message)
        }
      },
      onDidChangeViewState: () => ({ dispose: () => undefined }),
      onDidDispose: () => ({ dispose: () => undefined }),
      reveal: () => undefined,
      dispose: () => {
        panel.disposed = true
      },
    }
    shown.panels.push(panel)
    return panel
  }
  return { ...fake, window: { ...fake.window, createWebviewPanel } }
})

vi.mock("@miragon/modeler-shell/vscode/extension", () => ({
  connectThemeBridge: () => ({ dispose: () => undefined }),
  currentAppearance: () => ({}),
  renderWebviewHtml: () => "<html></html>",
}))

const ORDER = BpmnProcessId("pulse-order")
const { world } = FakeWorld.seed()

function connection(): Connection {
  const runtime = new FakeEngine(FakeWorld.seed().state)
  return {
    target: LOCAL_TARGET,
    badge: { name: "local", environment: "local", host: "localhost:8080" },
    runtime,
    diagrams: new DiagramCache(runtime),
    ...ConnectionLive.of(runtime),
  }
}

function statesOf(panel: (typeof shown.panels)[number]): PanelState[] {
  return panel.posted.map((message) => (message as { readonly state: PanelState }).state)
}

function managed() {
  const registry = new FakeRegistry([connection()])
  const attention = new WindowAttention()
  const manager = new PanelManager(
    Uri.file("/extension") as unknown as vscode.Uri,
    { registry: registry.asRegistry() } as unknown as PanelHost,
    new LiveWiring(attention, () => undefined),
  )
  const close = () => {
    manager.dispose()
    attention.dispose()
  }
  return { registry, manager, close }
}

async function narrowedDefinition() {
  const { registry, manager, close } = managed()
  manager.openDefinition(registry.all()[0]!, { bpmnProcessId: ORDER })
  const panel = shown.panels.at(-1)!
  panel.send({ type: "ready" })
  await vi.waitFor(() => {
    expect(statesOf(panel).at(-1)).toMatchObject({ status: "ready", refreshing: false })
  })
  panel.send({ type: "selectVersion", definitionId: world.definitionIds["order@1"] })
  panel.send({ type: "filterInstances", filter: { scope: "all" } })
  await settledOnVersionOne(panel)
  return { registry, panel, close }
}

async function settledOnVersionOne(panel: (typeof shown.panels)[number]): Promise<void> {
  await vi.waitFor(() => {
    expect(statesOf(panel).at(-1)).toMatchObject({
      status: "ready",
      refreshing: false,
      view: { selectedVersion: 1, filter: { scope: "all" } },
    })
  })
}

afterEach(() => {
  shown.panels.length = 0
  vi.useRealTimers()
})

describe("an open panel of Pulse for VS Code when the engines reload", () => {
  test("keeps its version and filter and shows its view while it reads on the new connection", async () => {
    const { registry, panel, close } = await narrowedDefinition()
    const before = panel.posted.length

    registry.reload([connection()])
    await settledOnVersionOne(panel)

    const since = statesOf(panel).slice(before)
    expect(since.map((state) => state.status)).not.toContain("loading")
    expect(since[0]).toMatchObject({ status: "ready", refreshing: true })
    close()
  })

  test("says so in the panel when its engine is gone and reads it again once it is back", async () => {
    const { registry, panel, close } = await narrowedDefinition()

    registry.reload([])

    expect(panel.disposed).toBe(false)
    expect(statesOf(panel).at(-1)).toMatchObject({
      status: "failed",
      problem: { title: "Pulse has no engine named local." },
    })
    registry.reload([connection()])
    await settledOnVersionOne(panel)
    close()
  })

  test("keeps the hold of an editor its page shows and reads nothing under it", async () => {
    vi.useFakeTimers()
    const { registry, manager, close } = managed()
    manager.openInstance(registry.all()[0]!, world.instanceIds["ORD-1001"])
    const panel = shown.panels.at(-1)!
    panel.send({ type: "ready" })
    await vi.waitFor(() => {
      expect(statesOf(panel).at(-1)).toMatchObject({ status: "ready", refreshing: false })
    })
    panel.send({ type: "holdLiveUpdates", held: true })
    const reloaded = connection()
    const reads = vi.spyOn(reloaded.runtime, "getInstanceDetail")

    registry.reload([reloaded])
    await vi.advanceTimersByTimeAsync(30_000)

    expect(reads).toHaveBeenCalledOnce()
    expect(statesOf(panel).at(-1)).toMatchObject({
      status: "ready",
      live: { status: "paused", reason: "editing" },
    })
    close()
  })

  test("ends the hold of an editor whose page VS Code rebuilt while its engine was gone", async () => {
    vi.useFakeTimers()
    const { registry, manager, close } = managed()
    manager.openInstance(registry.all()[0]!, world.instanceIds["ORD-1001"])
    const panel = shown.panels.at(-1)!
    panel.send({ type: "ready" })
    await vi.waitFor(() => {
      expect(statesOf(panel).at(-1)).toMatchObject({ status: "ready", refreshing: false })
    })
    panel.send({ type: "holdLiveUpdates", held: true })
    panel.visible = false
    registry.reload([])
    panel.visible = true
    panel.send({ type: "ready" })
    expect(statesOf(panel).at(-1)).toMatchObject({
      status: "failed",
      problem: { title: "Pulse has no engine named local." },
    })
    const reloaded = connection()
    const reads = vi.spyOn(reloaded.runtime, "getInstanceDetail")

    registry.reload([reloaded])
    await vi.advanceTimersByTimeAsync(30_000)

    expect(reads.mock.calls.length).toBeGreaterThan(1)
    expect(statesOf(panel).at(-1)).toMatchObject({ status: "ready", live: { status: "live" } })
    close()
  })
})
