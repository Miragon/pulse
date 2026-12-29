import type { BoardNavigation } from "@miragon/pulse-runtime-view/core"
import { HostedBoard, PageIntents } from "@miragon/pulse-runtime-view/host-kit"
import type { OrcaWorkerApi } from "orca/worker"
import type { FrameAction, ViewSpec } from "../protocol.js"
import type { EngineRegistry } from "./engine-registry.js"

export interface BoardHost {
  open(engine: string, spec: ViewSpec): void
  editEngines(): void
  askForLogin(engine: string): void
}

interface OpenBoard {
  text: string
  readonly hosted: HostedBoard
  collector: FrameAction[] | undefined
}

export class BoardViews {
  private readonly boards = new Map<string, OpenBoard>()

  constructor(
    private readonly orca: OrcaWorkerApi,
    private readonly registry: EngineRegistry,
    private readonly host: BoardHost,
  ) {
    registry.onDidChange(() => {
      for (const board of this.boards.values()) {
        board.hosted.reload()
      }
    })
  }

  attach(frame: string, text: string): void {
    this.closed(frame)
    const file = {
      fileName: "this board",
      read: () => Promise.resolve(board.text),
      navigation: this.navigationFor(frame),
    }
    const board: OpenBoard = {
      text,
      collector: undefined,
      hosted: new HostedBoard(file, this.registry, (message) => {
        this.orca.panels.post("cockpit.state", { message }, { panel: frame })
      }),
    }
    this.boards.set(frame, board)
  }

  changed(frame: string, text: string): boolean {
    const board = this.boards.get(frame)
    if (board === undefined) {
      return false
    }
    board.text = text
    board.hosted.reload()
    return true
  }

  async intent(
    frame: string,
    intent: unknown,
  ): Promise<{ known: boolean; actions: readonly FrameAction[] }> {
    const board = this.boards.get(frame)
    if (board === undefined) {
      return { known: false, actions: [] }
    }
    const admitted = PageIntents.admit(intent)
    if (admitted === undefined) {
      return { known: true, actions: [] }
    }
    const actions: FrameAction[] = []
    board.collector = actions
    await board.hosted.handle(admitted)
    board.collector = undefined
    return { known: true, actions }
  }

  dispose(): void {
    for (const frame of [...this.boards.keys()]) {
      this.closed(frame)
    }
  }

  knows(frame: string): boolean {
    return this.boards.has(frame)
  }

  closed(frame: string): void {
    this.boards.get(frame)?.hosted.dispose()
    this.boards.delete(frame)
  }

  private navigationFor(frame: string): BoardNavigation {
    return {
      openInstance: (engine, instanceId) => {
        this.host.open(engine, { view: "instance", instanceId })
      },
      openDefinition: (engine, process, filter) => {
        this.host.open(engine, { view: "definition", ...process, filter })
      },
      openEngine: (engine) => {
        this.host.open(engine, { view: "engine" })
      },
      openFile: () => {
        this.orca.log("Switch the tab to Source to edit the board file.")
      },
      editEngines: () => {
        this.host.editEngines()
      },
      setCredentials: (engine) => {
        this.host.askForLogin(engine)
      },
      copy: (text, label) => {
        this.boards.get(frame)?.collector?.push({ kind: "copy", text, label })
      },
    }
  }
}
