import { describe, expect, it } from "vitest"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "./module.js"

/**
 * The rules a server hands the model name only tools it registers: which writes there are follows
 * from the toolset AND the profiles, so a playbook written for a writable engine would send the
 * model to a tool that does not exist.
 */

const TOOLSETS = ["read-only", "operations", "admin"]
const BOOT = { authenticated: true }
const c7 = (readOnly: boolean) => ({ id: "c7", baseUrl: "http://a/engine-rest", readOnly })
const c8 = (readOnly: boolean) => ({ id: "c8", baseUrl: "http://c", flavor: "camunda8", readOnly })

const SERVERS: [string, object[]][] = [
  ["a writable Camunda 7 engine", [c7(false)]],
  ["a read-only Camunda 7 engine", [c7(true)]],
  ["a writable cluster", [c8(false)]],
  ["a read-only cluster", [c8(true)]],
  ["both writable", [c7(false), c8(false)]],
  ["only the cluster writable", [c7(true), c8(false)]],
  ["only the Camunda 7 engine writable", [c7(false), c8(true)]],
  ["both read-only", [c7(true), c8(true)]],
]

function serverOf(engines: object[], toolset: string) {
  const recording = recordingModuleServer()
  engineModule.createPlugin({ engines, toolset }, undefined, BOOT).register(recording.server)
  const text = engineModule.instructions({ engines, toolset }, BOOT) ?? ""
  return { text, registered: [...recording.tools.keys()] }
}

describe.each(SERVERS)("the instructions of a server with %s", (_, engines) => {
  it.each(TOOLSETS)("name no tool it does not register under %s", (toolset) => {
    const { text, registered } = serverOf(engines, toolset)
    const named = text.match(/\bengine_[a-z_]+[a-z](?![a-z_*])/g) ?? []
    expect(named.filter((name) => !registered.includes(name))).toEqual([])
  })

  it.each(TOOLSETS)("say how a plan is confirmed where a tool takes its token, %s", (toolset) => {
    const recording = recordingModuleServer()
    engineModule.createPlugin({ engines, toolset }, undefined, BOOT).register(recording.server)
    const plans = [...recording.tools.values()].some(({ config }) => {
      const { shape } = (config.inputSchema ?? {}) as { shape?: object }
      return shape !== undefined && "planToken" in shape
    })
    expect(serverOf(engines, toolset).text.includes("- Plans: ")).toBe(plans)
  })
})
