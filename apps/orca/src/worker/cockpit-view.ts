import {
  DefinitionPanel,
  MigrationPanel,
  type Attention,
  type BoundPanel,
  type LocalModel,
  type MigrationTarget,
} from "@miragon/pulse-runtime-view/core"
import type { HostMessage } from "@miragon/pulse-runtime-view/protocol"
import {
  type Connection,
  HostedPanel,
  type PageIntent,
  type PanelHosting,
  PanelTitle,
  type SessionFactory,
} from "@miragon/pulse-runtime-view/host-kit"
import type { OrcaWorkerApi } from "orca/worker"
import type { FrameAction } from "../protocol.js"

const GESTURE_WINDOW_MS = 3000

export interface ViewHosting extends PanelHosting {
  readonly attention: () => Attention
}

export class CockpitView {
  readonly hosted: HostedPanel<BoundPanel>
  private readonly frames = new Set<string>()
  private collector: FrameAction[] | undefined
  private title: string

  constructor(
    private readonly orca: OrcaWorkerApi,
    connection: Connection,
    createSession: SessionFactory<BoundPanel>,
    hosting: ViewHosting,
  ) {
    this.title = connection.target.name
    const surface = {
      isShown: () => !this.isEmpty,
      attention: hosting.attention,
      show: (message: HostMessage) => {
        this.show(message)
      },
    }
    this.hosted = new HostedPanel(surface, connection, createSession, hosting)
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
    this.hosted.pageClosed(frame)
  }

  async intent(frame: string, intent: PageIntent): Promise<readonly FrameAction[]> {
    const actions: FrameAction[] = []
    this.collector = actions
    const handled = this.hosted.handle(intent, frame).catch((error: unknown) => {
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
    const { session } = this.hosted
    if (session instanceof MigrationPanel) {
      void session.retarget(target)
    }
  }

  compareWith(local: LocalModel): void {
    const { session } = this.hosted
    if (session instanceof DefinitionPanel) {
      void session.compareWith(local)
    }
  }

  dispose(): void {
    this.hosted.dispose()
    this.frames.clear()
  }

  private show(message: HostMessage): void {
    this.title = PanelTitle.of(message.state, this.title)
    for (const frame of this.frames) {
      this.orca.panels.post("cockpit.state", { message }, { panel: frame })
    }
  }
}
