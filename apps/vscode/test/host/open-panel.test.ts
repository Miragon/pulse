import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  type InstanceDetail,
  type WaitState,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import {
  DiagramCache,
  EngineLane,
  type BoundPanel,
  type PanelContext,
  type PanelEffects,
} from "@miragon/pulse-runtime-view/core"
import {
  type Connection,
  ConnectionBuilder,
  EngineBulkRuns,
  type EngineTarget,
  LiveContexts,
  WriteAudit,
} from "@miragon/pulse-runtime-view/host-kit"
import { LOCAL_TARGET } from "./support/local-target.js"
import type { EngineCli } from "@miragon/pulse-runtime-view/ports"
import type { PanelState } from "@miragon/pulse-runtime-view/protocol"
import { describe, expect, test, vi } from "vitest"
import type * as vscode from "vscode"
import { CompositionRoot } from "../../src/host/composition-root.js"
import { VSCODE_WRITES_WORDING } from "../../src/host/connections/writes-wording.js"
import type { WindowAttention } from "../../src/host/live/window-attention.js"
import { OpenPanel, type OpenPanelHosting } from "../../src/host/panels/open-panel.js"
import { ConnectionLive } from "./support/connection-live.js"

vi.mock("vscode", () => import("./support/vscode-fake.js"))

vi.mock("@miragon/modeler-shell/vscode/extension", () => ({
  connectThemeBridge: () => ({ dispose: () => undefined }),
}))

const NOTHING = { dispose: () => undefined }

const CLI: EngineCli = { triggerCommand: () => "pulse advance i-1 --activity-id Parcel" }

function connection(cli?: EngineCli): Connection {
  const runtime = new FakeEngine(FakeWorld.seed().state)
  return {
    target: LOCAL_TARGET,
    badge: { name: "local", environment: "local", host: "localhost:8080" },
    runtime,
    diagrams: new DiagramCache(runtime),
    ...ConnectionLive.of(runtime),
    ...(cli === undefined ? {} : { cli }),
  }
}

const PAID: WaitState = {
  kind: "message",
  messageName: "PaymentReceived",
  instanceId: InstanceId("i-1"),
  elementId: ElementId("Event_Paid"),
}

const BEHIND_A_GATEWAY: InstanceDetail = {
  instance: {
    id: InstanceId("i-1"),
    definition: {
      id: DefinitionId("order:1:a"),
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: null,
      version: 1,
    },
    state: "running",
    hasIncident: false,
  },
  path: [],
  waitStates: [PAID],
  incidents: [],
  calledInstances: [],
  variables: [],
  truncated: { path: false, incidents: false, waitStates: false, variables: false },
}

function connectionTo(target: EngineTarget): Connection {
  return new ConnectionBuilder(
    CompositionRoot.create().engines,
    new WriteAudit({ info: () => undefined }),
    VSCODE_WRITES_WORDING,
  ).build(target, { kind: "none" }, "local", {
    writes: "localOnly",
    live: undefined,
    lane: new EngineLane(),
  })
}

const HOSTING: OpenPanelHosting = {
  effectsFor: () => ({}) as PanelEffects,
  backOf: () => undefined,
  sources: undefined,
  live: new LiveContexts(() => undefined),
  attention: { onDidChange: () => NOTHING, of: () => "hidden" } as unknown as WindowAttention,
  bulkRuns: new EngineBulkRuns(),
}

const SHOWN = {
  status: "ready",
  view: { kind: "engine", engine: { name: "local" } },
} as unknown as PanelState

class Page {
  readonly posted: unknown[] = []
  readonly panel: vscode.WebviewPanel
  private readonly received: ((message: unknown) => void)[] = []
  private readonly changed: (() => void)[] = []
  private readonly state = { title: "Pulse", visible: false }

  constructor() {
    this.panel = Object.assign(this.state, {
      webview: {
        postMessage: (message: unknown) => Promise.resolve(this.posted.push(message) > 0),
        onDidReceiveMessage: (listener: (message: unknown) => void) => {
          this.received.push(listener)
          return NOTHING
        },
      },
      onDidChangeViewState: (listener: () => void) => {
        this.changed.push(listener)
        return NOTHING
      },
    }) as unknown as vscode.WebviewPanel
  }

  send(message: unknown): void {
    this.received.forEach((listener) => {
      listener(message)
    })
  }

  show(): void {
    this.state.visible = true
    this.changed.forEach((listener) => {
      listener()
    })
  }
}

function opened() {
  const page = new Page()
  const contexts: PanelContext[] = []
  const noteActivity = vi.fn()
  const windowChanged = vi.fn<() => void>()
  const session = {
    attend: vi.fn(),
    handle: vi.fn(() => Promise.resolve()),
    resumeKept: vi.fn(() => Promise.resolve()),
    dispose: vi.fn(),
    rebound: () => session as unknown as BoundPanel,
    context: () => contexts[0]!,
  }
  const attention = {
    onDidChange: (listener: () => void) => {
      windowChanged.mockImplementation(listener)
      return NOTHING
    },
    of: (visible: boolean) => (visible ? "watched" : "hidden"),
    noteActivity,
  } as unknown as WindowAttention
  const create = (context: PanelContext) => {
    contexts.push(context)
    return session as unknown as BoundPanel
  }
  const open = new OpenPanel(page.panel, connection(), create, { ...HOSTING, attention })
  return { page, open, session, noteActivity, windowChanged }
}

function contextOf(given: Connection): PanelContext {
  const contexts: PanelContext[] = []
  const session = { attend: () => undefined, dispose: () => undefined } as unknown as BoundPanel
  new OpenPanel(
    new Page().panel,
    given,
    (context) => {
      contexts.push(context)
      return session
    },
    HOSTING,
  ).dispose()
  const [context] = contexts
  if (context === undefined) {
    throw new Error("no session was created")
  }
  return context
}

describe("a panel the extension opens", () => {
  test("hands its page's intents to the session, counts activity as use and closes with its tab", () => {
    const { page, open, session, noteActivity } = opened()

    for (const type of ["refresh", "activity", "nonsense"]) {
      page.send({ type })
    }
    open.dispose()

    expect(session.handle.mock.calls).toEqual([[{ type: "refresh" }]])
    expect(noteActivity).toHaveBeenCalledOnce()
    expect(session.dispose).toHaveBeenCalledWith("closed")
  })

  test("reads again on a new connection only while its tab shows, and says when that changes", () => {
    const { page, open, session, windowChanged } = opened()

    open.hosted.rebind(connection())
    expect(session.resumeKept).not.toHaveBeenCalled()
    page.show()
    open.hosted.rebind(connection())

    expect(session.resumeKept).toHaveBeenCalledOnce()
    expect(session.attend.mock.calls).toEqual([["hidden"], ["hidden"], ["watched"], ["watched"]])
    windowChanged()
    expect(session.attend).toHaveBeenCalledTimes(5)
  })

  test("names its tab after what it shows and by its first name while it shows nothing", () => {
    const { page, session } = opened()
    const { publish } = session.context()

    publish(SHOWN)
    expect(page.panel.title).toBe("local · Processes")
    publish({ status: "loading" } as PanelState)

    expect(page.panel.title).toBe("Pulse")
    expect(page.posted).toMatchObject([{ state: SHOWN }, { state: { status: "loading" } }])
  })

  test("hands its session the engine's CLI, which the move refusals name, and none without one", () => {
    expect(contextOf(connection(CLI)).cli).toBe(CLI)
    expect(contextOf(connection())).not.toHaveProperty("cli")
  })

  test.each([
    [
      "the default engine by --url with --auth none, so the CLI takes no profile or login",
      LOCAL_TARGET,
      "--url http://localhost:8080/engine-rest --auth none",
    ],
    [
      "an engine of the project file by its profile with its URL, which beats PULSE_CLI_URL",
      {
        ...LOCAL_TARGET,
        name: "shop-dev",
        endpoint: "http://localhost:8112/engine-rest",
        source: { kind: "file", path: "/shop/.pulse.json" },
      },
      "--profile shop-dev --url http://localhost:8112/engine-rest",
    ],
  ] as const)(
    "hands its session the CLI of the engine it shows, which names %s",
    (_, target: EngineTarget, options) => {
      const cli = contextOf(connectionTo(target)).cli

      expect(cli?.triggerCommand(BEHIND_A_GATEWAY, PAID)).toBe(
        `pulse advance i-1 --activity-id Event_Paid ${options}`,
      )
    },
  )
})
