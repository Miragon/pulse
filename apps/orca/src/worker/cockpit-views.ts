import type { Attention, LocalSources, MigrationTarget } from "@miragon/pulse-runtime-view/core"
import {
  type Connection,
  type WriteAudit,
  EngineBulkRuns,
  PageIntents,
  PanelOrigins,
} from "@miragon/pulse-runtime-view/host-kit"
import type { OrcaWorkerApi } from "orca/worker"
import type { FrameAction, ViewHandle, ViewRequest, ViewSpec } from "../protocol.js"
import { CockpitView, type ViewHosting } from "./cockpit-view.js"
import type { EffectsHost, ServiceHost, ViewNavigation } from "./effects-host.js"
import type { EngineRegistry } from "./engine-registry.js"
import { OrcaPanelEffects } from "./orca-panel-effects.js"
import { PanelFactories } from "./panel-factories.js"
import type { OrcaLive } from "./orca-live.js"
import { SurfaceWatch } from "./surface-watch.js"
import { ViewHandles } from "./view-handles.js"

export interface ViewsDependencies {
  readonly orca: OrcaWorkerApi
  readonly registry: EngineRegistry
  readonly live: OrcaLive
  readonly audit: WriteAudit
  readonly sources: LocalSources
  readonly services: ServiceHost
  readonly openFile: (request: ViewRequest) => Promise<string>
  readonly closed: (frame: string) => void
}

interface Attached {
  readonly attached: boolean
  readonly problem?: string
}

export class CockpitViews {
  private readonly views = new Map<string, CockpitView>()
  private readonly frames = new Map<string, string>()
  private readonly requests = new Map<string, ViewRequest>()
  private readonly migrations = new Map<string, MigrationTarget>()
  private readonly origins = new PanelOrigins((key) => this.views.has(key))
  private readonly bulkRuns = new EngineBulkRuns()
  readonly surfaces: SurfaceWatch

  constructor(private readonly deps: ViewsDependencies) {
    this.surfaces = new SurfaceWatch({
      changed: (frame, visible) => {
        this.attendFrame(frame, visible)
      },
      closed: (frame) => {
        this.detach(frame)
        deps.closed(frame)
      },
    })
    deps.registry.onDidChange(() => {
      this.rebindAll()
    })
    deps.live.onDidChange(() => {
      this.attendAll()
    })
  }

  async open(request: ViewRequest, origin?: string): Promise<string> {
    const key = ViewHandles.keyOf(request)
    this.requests.set(key, request)
    this.origins.remember(key, origin)
    if (request.view === "model") {
      void this.compareAgain(key, request.modelPath)
    }
    return this.deps.openFile(request)
  }

  async openMigration(engine: string, target: MigrationTarget, origin: string): Promise<string> {
    const request: ViewRequest = { engine, view: "migration", bpmnProcessId: target.bpmnProcessId }
    const key = ViewHandles.keyOf(request)
    this.migrations.set(key, target)
    this.views.get(key)?.retarget(target)
    return this.open(request, origin)
  }

  goBack(key: string): void {
    const origin = this.origins.of(key)
    const request = origin === undefined ? undefined : this.requests.get(origin)
    if (request !== undefined) {
      this.logged(request.view, this.deps.openFile(request))
    }
  }

  frameAction(key: string, action: FrameAction): void {
    this.views.get(key)?.frameAction(action)
  }

  async attach(frame: string, text: string): Promise<Attached> {
    const handle = ViewHandles.parse(text)
    if (handle === undefined) {
      return { attached: false, problem: "This file is not a Pulse view." }
    }
    const connection = this.deps.registry.byName(handle.engine)
    if (connection === undefined) {
      return {
        attached: false,
        problem: `Pulse has no engine named ${handle.engine}. Check your project file.`,
      }
    }
    const key = ViewHandles.keyOf(handle)
    this.detach(frame)
    const view = this.views.get(key) ?? (await this.created(key, handle, connection))
    if (typeof view === "string") {
      return { attached: false, problem: view }
    }
    view.attach(frame)
    this.frames.set(frame, key)
    view.hosted.attend()
    return { attached: true }
  }

  async intent(
    frame: string,
    intent: unknown,
  ): Promise<{ known: boolean; actions: readonly FrameAction[] }> {
    const view = this.viewOf(frame)
    if (view === undefined) {
      return { known: false, actions: [] }
    }
    const admitted = PageIntents.admit(intent, () => {
      this.deps.live.noteActivity()
    })
    const actions = admitted === undefined ? [] : await view.intent(frame, admitted)
    return { known: true, actions }
  }

  focusOf(frame: string): string | undefined {
    const key = this.frames.get(frame)
    const spec = key === undefined ? undefined : this.requests.get(key)
    if (spec === undefined) {
      return undefined
    }
    if (!("bpmnProcessId" in spec)) {
      return `engine|${spec.engine}`
    }
    const tenant = spec.view === "definition" && spec.tenantId ? `|${spec.tenantId}` : ""
    return `definition|${spec.engine}|${spec.bpmnProcessId}${tenant}`
  }

  dispose(): void {
    this.surfaces.dispose()
    for (const view of this.views.values()) {
      view.dispose()
    }
    this.views.clear()
    this.frames.clear()
  }

  nudgeLocal(): void {
    for (const view of this.views.values()) {
      view.hosted.nudgeLocal()
    }
  }

  private logged(view: string, opening: Promise<string>): void {
    void opening.catch((error: unknown) => {
      this.deps.orca.log(`open ${view} failed: ${String(error)}`)
    })
  }

  private async compareAgain(key: string, modelPath: string): Promise<void> {
    const local = await PanelFactories.localModel(modelPath)
    if (local !== undefined) {
      this.views.get(key)?.compareWith(local)
    }
  }

  private async created(
    key: string,
    handle: ViewHandle,
    connection: Connection,
  ): Promise<CockpitView | string> {
    const panel = await PanelFactories.of(handle, this.migrations.get(key))
    if (typeof panel === "string") {
      return panel
    }
    const opened = this.views.get(key)
    if (opened !== undefined) {
      return opened
    }
    this.requests.set(key, handle)
    const view = new CockpitView(this.deps.orca, connection, panel, this.hostingOf(key))
    this.views.set(key, view)
    return view
  }

  private hostingOf(key: string): ViewHosting {
    return {
      live: this.deps.live.contexts,
      bulkRuns: this.bulkRuns,
      sources: this.deps.sources,
      effectsFor: (connection) =>
        new OrcaPanelEffects(connection, key, this.effectsHost(), this.deps.audit),
      backOf: () => this.backOf(key),
      attention: () => this.attentionOf(key),
    }
  }

  private effectsHost(): EffectsHost {
    return { services: this.deps.services, navigation: this.navigation() }
  }

  private navigation(): ViewNavigation {
    return {
      open: (engine: string, spec: ViewSpec, origin: string) => {
        this.logged(spec.view, this.open({ engine, ...spec }, origin))
      },
      openMigration: (engine: string, target: MigrationTarget, origin: string) => {
        this.logged("migration", this.openMigration(engine, target, origin))
      },
      goBack: (key: string) => {
        this.goBack(key)
      },
      frameAction: (key: string, action: FrameAction) => {
        this.frameAction(key, action)
      },
    }
  }

  private backOf(key: string) {
    const origin = this.origins.of(key)
    const view = origin === undefined ? undefined : this.views.get(origin)
    return view === undefined ? undefined : { label: view.label }
  }

  private viewOf(frame: string): CockpitView | undefined {
    const key = this.frames.get(frame)
    return key === undefined ? undefined : this.views.get(key)
  }

  private detach(frame: string): void {
    const key = this.frames.get(frame)
    const view = key === undefined ? undefined : this.views.get(key)
    this.frames.delete(frame)
    if (key === undefined || view === undefined) {
      return
    }
    view.detach(frame)
    if (view.isEmpty) {
      view.dispose()
      this.views.delete(key)
      this.origins.forget(key)
    } else {
      view.hosted.attend()
    }
  }

  private attendFrame(frame: string, visible: boolean): void {
    if (visible) {
      this.deps.live.noteActivity()
    }
    const key = this.frames.get(frame)
    if (key !== undefined) {
      this.views.get(key)?.hosted.attend()
    }
  }

  private attendAll(): void {
    for (const view of this.views.values()) {
      view.hosted.attend()
    }
  }

  private attentionOf(key: string): Attention {
    const visible = [...this.frames].some(
      ([frame, shown]) => shown === key && !this.surfaces.isHidden(frame),
    )
    return this.deps.live.of(visible)
  }

  private rebindAll(): void {
    for (const view of this.views.values()) {
      view.hosted.follow(this.deps.registry)
    }
  }
}
