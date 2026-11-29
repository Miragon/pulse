import type { EngineInfo } from "@miragon/pulse-engine-core"
import type { CredentialStore, EngineTarget } from "@miragon/pulse-runtime-view/host-kit"
import { vi } from "vitest"
import { AddEngineCommand } from "../../../src/host/commands/add-engine-command.js"
import type { OpenTargetsFileCommand } from "../../../src/host/commands/open-targets-file-command.js"
import type { ConnectionRegistry } from "../../../src/host/connections/connection-registry.js"
import { fake } from "./add-engine-vscode.js"
import { ScriptedPrompts } from "./scripted-prompts.js"

export const SAVE = "$(check) Save and connect"
export const CLUSTER = "12345678-90ab-cdef-1234-567890abcdef"
export const FILE = "/work/.pulse.json"
export const SAAS = [
  "Camunda 8 SaaS",
  "bru-2",
  CLUSTER,
  "client-id",
  "s3cret",
  "zeebe.camunda.io",
  "saas-bru-2",
]
export const ENGINE = () => Promise.resolve({ product: "Camunda 8", version: "8.9.28" })

export function adding(
  answers: readonly (string | undefined)[],
  describe: () => Promise<EngineInfo> = ENGINE,
  source = FILE,
) {
  const write = vi.fn<CredentialStore["write"]>((target, login) => {
    const path = target.source.kind === "default" ? "" : target.source.path
    fake.log.push(`secret ${target.name} ${login.identity ?? ""} ${path}`)
    return Promise.resolve()
  })
  const openFile = vi.fn<OpenTargetsFileCommand["run"]>(() => Promise.resolve())
  const registry = {
    all: () => [{ target: { name: "shop-dev" } }],
    reload: () => {
      fake.log.push("reload")
      return Promise.resolve()
    },
    activate: (name: string) => {
      fake.log.push(`activate ${name}`)
      return Promise.resolve()
    },
    byName: (name: string) => ({
      target: { name, source: { kind: "file", path: source } } as EngineTarget,
      badge: { name, environment: "test", host: "bru-2.api.camunda.io" },
      runtime: { describeEngine: describe },
    }),
  }
  const prompts = new ScriptedPrompts(answers)
  const command = new AddEngineCommand(
    registry as unknown as ConnectionRegistry,
    { write },
    { run: openFile },
    prompts,
  )
  return { command, prompts, openFile }
}

export function profiles(): Readonly<Record<string, unknown>> {
  const file = JSON.parse(fake.files.get(FILE) ?? "{}") as { profiles?: Record<string, unknown> }
  return file.profiles ?? {}
}
