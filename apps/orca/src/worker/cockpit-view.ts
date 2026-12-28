import {
  DefinitionPanel,
  MigrationPanel,
  StatePublisher,
  type Attention,
  type BoundPanel,
  type LocalModel,
  type MigrationTarget,
  type PanelContext,
} from "@miragon/pulse-runtime-view/core"
import type { BackLink, PanelState, WebviewIntent } from "@miragon/pulse-runtime-view/protocol"
import { type Connection, PanelBinding, PanelTitle } from "@miragon/pulse-runtime-view/host-kit"
import type { OrcaWorkerApi } from "orca/worker"
import type { FrameAction } from "../protocol.js"
import { FrameHolds } from "./frame-holds.js"

const GESTURE_WINDOW_MS = 3000

export type ContextFactory = (
  connection: Connection,
  publish: (state: PanelState) => void,
) => PanelContext
export type PanelFactory = (context: PanelContext) => BoundPanel

export class CockpitView {
  private readonly frames = new Set<string>()
  private readonly holds = new FrameHolds()
  private readonly binding: PanelBinding<BoundPanel>
  private collector: FrameAction[] | undefined
  private title: string
  private readonly publisher: StatePublisher

  constructor(
    private readonly orca: OrcaWorkerApi,
    private connection: Connection,
    private readonly create: { readonly panel: PanelFactory; readonly context: ContextFactory },
    private readonly backOf: () => BackLink | undefined,
  ) {
    this.title = connection.target.name
    this.publisher = new StatePublisher((message) => {
      const back = this.backOf()
      const posted = back === undefined ? message : { ...message, back }
      for (const frame of this.frames) {
        this.orca.panels.post("cockpit.state", { message: posted }, { panel: frame })
      }
    })
    this.binding = new PanelBinding(this.create.panel(this.contextOf(connection)), (state) => {
      this.show(state)
    })
  }

  get engineName(): string {
    return this.connection.target.name
  }

  get label(): string {
    return this.title
  }

  get isEmpty(): boolean {
    return this.frames.size === 0
  }

  attach(frame: string): void {
    this.frames.add(frame)
  }

  detach(frame: string): void {
    this.frames.delete(frame)
    if (this.holds.release(frame)) {
      void this.binding.handle({ type: "holdLiveUpdates", held: false })
    }
  }

  async intent(frame: string, intent: WebviewIntent): Promise<readonly FrameAction[]> {
    const actions: FrameAction[] = []
    this.collector = actions
    const handled = this.handleFrom(frame, intent).catch((error: unknown) => {
      this.orca.log(`intent ${intent.type} failed: ${String(error)}`)
    })
    await Promise.race([handled, new Promise((resolve) => setTimeout(resolve, GESTURE_WINDOW_MS))])
    if (this.collector === actions) {
      this.collector = undefined
    }
    return actions
  }

  frameAction(action: FrameAction): void {
    if (this.collector === undefined) {
      this.orca.log(`${action.kind} needs a click in the view; it came too late`)
      return
    }
    this.collector.push(action)
  }

  retarget(target: MigrationTarget): void {
    const { session } = this.binding
    if (session instanceof MigrationPanel) {
      void session.retarget(target)
    }
  }

  compareWith(local: LocalModel): void {
    const { session } = this.binding
    if (session instanceof DefinitionPanel) {
      void session.compareWith(local)
    }
  }

  rebind(connection: Connection): void {
    if (connection === this.connection && !this.binding.isGone) {
      return
    }
    this.connection = connection
    this.binding.rebind(this.contextOf(connection))
    if (!this.isEmpty && !connection.lane.isBlocked) {
      void this.binding.resume()
    }
  }

  lose(): void {
    this.binding.lose(this.connection.badge)
  }

  attend(attention: Attention): void {
    this.binding.attend(attention)
  }

  nudgeLocal(): void {
    if (this.connection.badge.environment === "local") {
      this.binding.nudge()
    }
  }

  dispose(): void {
    this.binding.dispose()
    this.frames.clear()
  }

  private handleFrom(frame: string, intent: WebviewIntent): Promise<void> {
    switch (intent.type) {
      case "holdLiveUpdates":
        return this.binding.handle({ ...intent, held: this.holds.hold(frame, intent.held) })
      case "ready":
        this.holds.release(frame)
        return this.holds.isHeld ? this.binding.resume() : this.binding.handle(intent)
      default:
        return this.binding.handle(intent)
    }
  }

  private contextOf(connection: Connection): PanelContext {
    return this.create.context(connection, (state) => {
      this.show(state)
    })
  }

  private show(state: PanelState): void {
    this.title = PanelTitle.of(state, this.title)
    this.publisher.publish(state)
  }
}
