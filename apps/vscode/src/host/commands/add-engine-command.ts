import * as vscode from "vscode"
import { Problems } from "@miragon/pulse-runtime-view/core"
import {
  type CredentialStore,
  type DraftFile,
  type EngineSetup,
  type EngineTarget,
  EngineSetups,
  NotificationText,
  type PreparedEngine,
  SetupDraft,
  type SetupValues,
  UserConfigLocation,
} from "@miragon/pulse-runtime-view/host-kit"
import type { ConnectionRegistry } from "../connections/connection-registry.js"
import { FileErrors } from "../connections/file-errors.js"
import { PulseSettings } from "../connections/pulse-settings.js"
import { TargetsFile } from "../connections/targets-file.js"
import { UserConfigFile } from "../connections/user-config-file.js"
import type { Command } from "./command.js"
import { COMMAND } from "./command-ids.js"
import type { OpenTargetsFileCommand } from "./open-targets-file-command.js"
import type { PromptItem, Prompts } from "./prompts.js"
import { SetupSteps } from "./setup-steps.js"

const KIND_QUESTION = "Which engine do you want to add?"
const CHANGE = "Change the details"
const OPEN_FILE = `Open ${TargetsFile.NAME}`
const NO_FOLDER = `Add Engine writes the engine into ${TargetsFile.NAME} of a folder. Open a folder, or add the profile to your CLI config with Configure Engines.`

interface Draft {
  readonly folder: vscode.Uri
  readonly setup: EngineSetup
  readonly values: SetupValues
  readonly written?: string
}

type FileRead =
  | { readonly kind: "read"; readonly text: string }
  | { readonly kind: "missing" }
  | { readonly kind: "unreadable"; readonly code: string }

export class AddEngineCommand implements Command {
  readonly id = COMMAND.addEngine

  private readonly steps: SetupSteps

  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly store: Pick<CredentialStore, "write">,
    private readonly profileFile: Pick<OpenTargetsFileCommand, "run">,
    private readonly prompts: Prompts,
  ) {
    this.steps = new SetupSteps(prompts)
  }

  async run(): Promise<void> {
    const kind = await this.prompts.pick("Add Engine", AddEngineCommand.kinds(), KIND_QUESTION)
    if (kind === undefined) {
      return
    }
    const setup = EngineSetups.of(kind, this.taken())
    if (setup === undefined) {
      await this.profileFile.run()
      return
    }
    const folder = await this.folder()
    const values = folder === undefined ? undefined : await this.steps.ask(setup)
    if (folder !== undefined && values !== undefined) {
      await this.finish({ folder, setup, values })
    }
  }

  private taken(): ReadonlySet<string> {
    return new Set(this.registry.all().map((connection) => connection.target.name))
  }

  private async folder(): Promise<vscode.Uri | undefined> {
    const location = UserConfigFile.location()
    if (location.explicit) {
      void vscode.window.showWarningMessage(
        `${UserConfigLocation.VARIABLE} names ${location.path}, so Pulse reads no ${TargetsFile.NAME} and would not show an engine added there. Add its profile to that file with Configure Engines.`,
      )
      return undefined
    }
    const folders = vscode.workspace.workspaceFolders ?? []
    if (folders.length === 0) {
      void vscode.window.showInformationMessage(NO_FOLDER)
      return undefined
    }
    const chosen =
      folders.length === 1
        ? folders[0]
        : await vscode.window.showWorkspaceFolderPick({
            placeHolder: `Which folder's ${TargetsFile.NAME} gets the engine?`,
            ignoreFocusOut: true,
          })
    return chosen?.uri
  }

  private async finish(draft: Draft): Promise<void> {
    const prepared = SetupDraft.prepare(await this.fileIn(draft.folder), draft)
    if ("refused" in prepared) {
      await this.offerChange(draft, prepared.refused)
      return
    }
    await this.save(TargetsFile.in(draft.folder), prepared, draft.written)
    const problem = await this.check(prepared.target)
    if (problem !== undefined) {
      await this.offerChange({ ...draft, written: prepared.target.name }, problem)
    }
  }

  private async save(
    file: vscode.Uri,
    prepared: PreparedEngine,
    written: string | undefined,
  ): Promise<void> {
    if (prepared.login !== undefined) {
      await this.store.write(prepared.target, prepared.login)
    }
    await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(prepared.text))
    await PulseSettings.classify(prepared.target.name, prepared.environment, written)
    await this.registry.reload()
    await this.registry.activate(prepared.target.name)
  }

  private async check(target: EngineTarget): Promise<string | undefined> {
    const connection = this.registry.byName(target.name)
    if (connection === undefined || !AddEngineCommand.sameFile(connection.target, target)) {
      return `Pulse reads another engine named ${target.name}: your CLI config or another ${TargetsFile.NAME} names one too. Choose another name.`
    }
    try {
      const engine = await connection.runtime.describeEngine()
      void vscode.window.showInformationMessage(
        `Pulse reads ${target.name}: ${engine.product} ${engine.version}.`,
      )
      await vscode.commands.executeCommand(COMMAND.openEngineOverview, target.name)
      return undefined
    } catch (error) {
      const problem = Problems.of(error, connection.badge)
      return `${problem.title} ${problem.detail}`
    }
  }

  private async offerChange(draft: Draft, problem: string): Promise<void> {
    const choice = await vscode.window.showErrorMessage(
      NotificationText.withoutLinks(problem),
      CHANGE,
      OPEN_FILE,
    )
    if (choice === OPEN_FILE) {
      await this.profileFile.run(TargetsFile.in(draft.folder).fsPath)
      return
    }
    const values =
      choice === CHANGE ? await this.steps.review(draft.setup, draft.values) : undefined
    if (values !== undefined) {
      await this.finish({ ...draft, values })
    }
  }

  private async fileIn(folder: vscode.Uri): Promise<DraftFile> {
    const file = TargetsFile.in(folder)
    const current = await AddEngineCommand.read(file)
    if (current.kind === "read") {
      return { path: file.fsPath, text: current.text }
    }
    if (current.kind === "unreadable") {
      return { path: file.fsPath, unreadable: current.code }
    }
    const former = await AddEngineCommand.read(vscode.Uri.joinPath(folder, TargetsFile.FORMER_NAME))
    return former.kind === "missing"
      ? { path: file.fsPath }
      : { path: file.fsPath, formerOnly: true }
  }

  private static kinds(): PromptItem<string>[] {
    return EngineSetups.kinds().map((choice) => ({
      label: choice.label,
      detail: choice.detail,
      item: choice.value,
    }))
  }

  private static read(file: vscode.Uri): Promise<FileRead> {
    return Promise.resolve(vscode.workspace.fs.readFile(file)).then(
      (bytes): FileRead => ({ kind: "read", text: new TextDecoder().decode(bytes) }),
      (error: unknown): FileRead =>
        FileErrors.isMissing(error)
          ? { kind: "missing" }
          : { kind: "unreadable", code: FileErrors.codeOf(error) },
    )
  }

  private static sameFile(found: EngineTarget, added: EngineTarget): boolean {
    return (
      found.source.kind === "file" &&
      added.source.kind === "file" &&
      found.source.path === added.source.path
    )
  }
}
