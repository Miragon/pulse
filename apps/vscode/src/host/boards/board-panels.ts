import type { BoardNavigation, OpenOptions } from "@miragon/pulse-runtime-view/core"
import type { HostMessage } from "@miragon/pulse-runtime-view/protocol"
import * as vscode from "vscode"
import { COMMAND } from "../commands/command-ids.js"
import { type Connection, HostedBoard } from "@miragon/pulse-runtime-view/host-kit"
import type { ConnectionRegistry } from "../connections/connection-registry.js"
import type { PanelManager } from "../panels/panel-manager.js"
import { BoardFiles } from "./board-files.js"
import { OpenBoard } from "./open-board.js"

export class BoardPanels implements vscode.Disposable {
  private readonly boards = new Map<string, OpenBoard>()
  private readonly subscription: vscode.Disposable

  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly panels: PanelManager,
  ) {
    this.subscription = registry.onDidChange(() => {
      for (const board of this.boards.values()) {
        board.hosted.reload()
      }
    })
  }

  open(file: vscode.Uri): void {
    const key = file.toString()
    const existing = this.boards.get(key)
    if (existing !== undefined) {
      existing.panel.reveal()
      return
    }
    const panel = this.panels.createWebview(BoardFiles.nameOf(file), vscode.ViewColumn.Active)
    const board = new OpenBoard(panel, (show) => this.hostedBoard(file, show))
    panel.onDidDispose(() => {
      this.boards.delete(key)
      board.dispose()
    })
    this.boards.set(key, board)
  }

  changed(file: vscode.Uri): void {
    this.boards.get(file.toString())?.hosted.reload()
  }

  dispose(): void {
    this.subscription.dispose()
    for (const board of this.boards.values()) {
      board.panel.dispose()
    }
  }

  private hostedBoard(file: vscode.Uri, show: (message: HostMessage) => void): HostedBoard {
    const board = {
      fileName: BoardFiles.nameOf(file),
      read: () => BoardFiles.read(file),
      navigation: this.navigationFor(file),
    }
    return new HostedBoard(board, this.registry, show)
  }

  private navigationFor(file: vscode.Uri): BoardNavigation {
    const on = (engine: string, run: (connection: Connection) => void): void => {
      const connection = this.registry.byName(engine)
      if (connection !== undefined) {
        run(connection)
      }
    }
    return {
      openInstance: (engine, instanceId, options) => {
        on(engine, (connection) => {
          this.panels.openInstance(connection, instanceId, this.columnFor(options))
        })
      },
      openDefinition: (engine, process, filter, options) => {
        on(engine, (connection) => {
          this.panels.openDefinition(connection, { ...process, filter }, this.columnFor(options))
        })
      },
      openEngine: (engine, options) => {
        on(engine, (connection) => {
          this.panels.openEngine(connection, this.columnFor(options))
        })
      },
      openFile: () => {
        void vscode.window.showTextDocument(file, { viewColumn: vscode.ViewColumn.Beside })
      },
      editEngines: () => {
        void vscode.commands.executeCommand(COMMAND.openTargetsFile)
      },
      setCredentials: (engine) => {
        on(engine, (connection) => {
          void vscode.commands.executeCommand(COMMAND.setCredentials, { connection })
        })
      },
      copy: (text, label) => {
        void vscode.env.clipboard.writeText(text)
        vscode.window.setStatusBarMessage(`$(check) Copied ${label}`, 2000)
      },
    }
  }

  private columnFor(options: OpenOptions): vscode.ViewColumn {
    return options.toSide ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active
  }
}
