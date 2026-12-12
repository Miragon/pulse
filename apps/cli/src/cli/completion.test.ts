import { afterEach, describe, expect, it, vi } from "vitest"
import { execute, fakeRuntime } from "../../test/support/fake-runtime.js"
import { AUTH_TYPES, FLAVORS, OUTPUT_FORMATS } from "../config/types.js"
import { run } from "./run.js"

async function candidates(words: readonly string[], runtime = fakeRuntime()): Promise<string[]> {
  const printed: string[] = []
  vi.spyOn(console, "log").mockImplementation((line: unknown) => {
    printed.push(String(line))
  })
  const result = await execute(run, ["complete", "--", ...words], runtime)
  expect(result.code, result.stderr).toBe(0)
  return printed.filter((line) => !line.startsWith(":"))
}

async function names(words: readonly string[]): Promise<string[]> {
  return (await candidates(words)).map((line) => line.split("\t")[0] ?? "")
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("shell completion", () => {
  it("completes groups and workflow commands with their one-line summary", async () => {
    expect(await candidates(["ins"])).toEqual([
      "inspect\tShow where a process instance waits and why: wait states, incidents with root cause, called instances, variables",
    ])
    expect(await names(["process-inst"])).toEqual(["process-instance", "process-instance-comment"])
  })

  it("completes the commands of a group, one line each", async () => {
    const lines = await candidates(["process-instance", ""])
    expect(lines).toContain("list\tList process instances")
    expect(lines.every((line) => /^[a-z][\w-]*\t/.test(line))).toBe(true)
  })

  it("lists the commands of config and auth by the first clause of their description", async () => {
    expect(await candidates(["config", "se"])).toEqual(["set\tCreate or update a profile"])
    const lines = [...(await candidates(["config", ""])), ...(await candidates(["auth", ""]))]
    expect(lines.filter((line) => /[.:;]\s/.test(line.split("\t")[1] ?? ""))).toEqual([])
  })

  it("completes the options of an operation", async () => {
    expect(await names(["process-instance", "list", "--business-key"])).toEqual([
      "--business-key",
      "--business-key-like",
    ])
  })

  it("offers the allowed values of operation and global options", async () => {
    expect(await names(["process-instance", "list", "--sort-order", ""])).toEqual(["asc", "desc"])
    expect(await names(["process-instance", "list", "--output", ""])).toEqual(["json", "table"])
    expect(await names(["ping", "--flavor", ""])).toEqual([...FLAVORS])
  })

  it("offers the auth types and the values a profile stores", async () => {
    expect(await names(["ping", "--auth", ""])).toEqual([...AUTH_TYPES])
    expect(await names(["config", "set", "prod", "--auth", "c"])).toEqual(["clientCredentials"])
    expect(await names(["config", "set", "prod", "--flavor", ""])).toEqual([...FLAVORS])
    expect(await names(["config", "set", "prod", "--output", ""])).toEqual([...OUTPUT_FORMATS])
  })

  it("completes the commands of a group after global options typed before it", async () => {
    expect(await names(["--profile", "dev", "-o", "json", "task", "cl"])).toEqual(["claim"])
  })

  it("completes them after a global option with its value attached", async () => {
    expect(await names(["--profile=dev", "task", "cl"])).toEqual(["claim"])
    expect(await names(["--output=json", "-ojson", "task", "cl"])).toEqual(["claim"])
    expect(await names(["-ojson", "task", "claim", "--user"])).toEqual(["--user-id"])
  })
})

describe("shell completion scripts", () => {
  it.each(["bash", "zsh", "fish", "powershell"])("prints the %s script", async (shell) => {
    const printed: string[] = []
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      printed.push(String(line))
    })
    const result = await execute(run, ["completion", shell], fakeRuntime())
    expect(result.code).toBe(0)
    expect(printed.join("\n")).toMatch(/pulse complete '?--/)
  })

  it("names the completion command in a usage error", async () => {
    const result = await execute(run, ["completion", "tcsh"], fakeRuntime())
    expect(result.code).toBe(2)
    expect(JSON.parse(result.stderr)).toMatchObject({
      error: { code: "USAGE", hint: 'Run "pulse completion --help" for the usage.' },
    })
  })
})

describe("shell completion on a Camunda 8 cluster", () => {
  const cluster = () => fakeRuntime({ env: { PULSE_CLI_FLAVOR: "camunda8" } })

  it("prints the scripts and completes the commands, which read no engine", async () => {
    const printed: string[] = []
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      printed.push(String(line))
    })
    const result = await execute(run, ["completion", "bash"], cluster())
    expect(result.code, result.stderr).toBe(0)
    expect(printed.join("\n")).toContain("complete -F __pulse_complete pulse")
    vi.restoreAllMocks()
    expect(await candidates(["pi"], cluster())).toEqual([
      "ping\tCheck the connection to the engine",
    ])
  })
})
