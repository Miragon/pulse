import { vi } from "vitest"

interface Folder {
  readonly uri: { readonly fsPath: string }
}

type Settings = Readonly<Record<string, unknown>>

export const fake = {
  log: [] as string[],
  files: new Map<string, string>(),
  unreadable: new Map<string, string>(),
  folders: [] as Folder[],
  user: undefined as Settings | undefined,
  window: {
    showInformationMessage: vi.fn<(message: string) => Promise<undefined>>(),
    showWarningMessage: vi.fn<(message: string) => Promise<undefined>>(),
    showErrorMessage: vi.fn<(message: string, ...items: string[]) => Promise<string | undefined>>(),
    showWorkspaceFolderPick: vi.fn<() => Promise<Folder | undefined>>(),
  },
  commands: { executeCommand: vi.fn<(command: string, ...args: unknown[]) => Promise<void>>() },
}

export function reset(): void {
  fake.log.length = 0
  fake.files.clear()
  fake.unreadable.clear()
  fake.folders = [{ uri: { fsPath: "/work" } }]
  fake.user = { "shop-prod": "production" }
  fake.window.showErrorMessage.mockResolvedValue(undefined)
}

function failure(code: string): Error {
  return Object.assign(new Error(code), { code })
}

export const window = fake.window
export const commands = fake.commands
export const ConfigurationTarget = { Global: "global" }
export const Uri = {
  joinPath: (base: { fsPath: string }, ...parts: string[]) => ({
    fsPath: [base.fsPath, ...parts].join("/"),
  }),
}
export const workspace = {
  get workspaceFolders() {
    return fake.folders
  },
  fs: {
    readFile: (uri: { fsPath: string }) => {
      const code = fake.unreadable.get(uri.fsPath)
      const text = fake.files.get(uri.fsPath)
      if (code !== undefined) {
        return Promise.reject(failure(code))
      }
      return text === undefined
        ? Promise.reject(failure("FileNotFound"))
        : Promise.resolve(new TextEncoder().encode(text))
    },
    writeFile: (uri: { fsPath: string }, bytes: Uint8Array) => {
      fake.log.push(`write ${uri.fsPath}`)
      fake.files.set(uri.fsPath, new TextDecoder().decode(bytes))
      return Promise.resolve()
    },
  },
  getConfiguration: () => ({
    inspect: () => ({ globalValue: fake.user }),
    update: (key: string, value: Settings, target: unknown) => {
      fake.log.push(`settings ${key} ${JSON.stringify(value)} ${String(target)}`)
      fake.user = value
      return Promise.resolve()
    },
  }),
}
