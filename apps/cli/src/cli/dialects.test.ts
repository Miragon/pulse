/**
 * Every command that runs names the API dialects it serves (its mark), and one rule refuses a run
 * whose engine speaks another: DIALECT_NOT_SERVED (exit 3) before the action, so nothing reads
 * stdin, opens a session, writes a file or sends a request. A Camunda 8 cluster (the camunda8
 * adapter) runs `ping`, `status`, `inspect`, `wait`, `auth` and the commands that read no engine
 * (`commands`, `describe`, `guide`, `config`, `completion`); every other command refuses it.
 */

import type { Command } from "commander"
import { describe, expect, it } from "vitest"
import { asksCluster, fakeCluster } from "../../test/support/fake-cluster.js"
import { fakeServer, json } from "../../test/support/fake-fetch.js"
import { fakeRuntime, type FakeRuntime } from "../../test/support/fake-runtime.js"
import { operationsInGroup } from "../catalog/catalog.js"
import type { EngineAdapter } from "../engine-port/engine-adapter.js"
import { camunda7 } from "../engines/camunda7/adapter.js"
import { camunda8 } from "../engines/camunda8/adapter.js"
import { normalizeArgv } from "./argv.js"
import { subcommand } from "./command.js"
import type { CliContext, CliState } from "./context.js"
import { dialectsOf, servedBy } from "./dialects.js"
import { reportError } from "./errors.js"
import { registerOperation } from "./operation.js"
import { createProgram, hasSubcommands } from "./program.js"

/** The commands that serve a cluster too: ping, status, inspect, wait, auth, and those that read none. */
const BOTH = [
  "pulse auth login",
  "pulse auth logout",
  "pulse auth status",
  "pulse commands",
  "pulse complete",
  "pulse completion",
  "pulse config delete",
  "pulse config list",
  "pulse config path",
  "pulse config set",
  "pulse config show",
  "pulse config unset",
  "pulse config use",
  "pulse describe",
  "pulse guide",
  "pulse inspect",
  "pulse ping",
  "pulse status",
  "pulse wait",
]

function contextOf(runtime: FakeRuntime, engine: EngineAdapter, state: CliState = {}): CliContext {
  return { runtime, engine, catalog: engine.catalog, state }
}

/** The program with every group's commands registered, as a run registers the addressed one. */
function wholeProgram(context: CliContext): Command {
  const program = createProgram([], context)
  for (const group of program.commands) {
    for (const operation of operationsInGroup(context.catalog, group.name())) {
      registerOperation(group, operation, context)
    }
  }
  return program
}

/** Every command below `command`, depth first, with its command line. */
function commandsOf(command: Command, line = command.name()): [string, Command][] {
  return command.commands.flatMap((child) => {
    const childLine = `${line} ${child.name()}`
    return [[childLine, child] as [string, Command], ...commandsOf(child, childLine)]
  })
}

/** The command lines of the commands that run (no subcommands) without a mark. */
function unmarked(program: Command): string[] {
  return commandsOf(program)
    .filter(([, command]) => command.commands.length === 0 && dialectsOf(command) === undefined)
    .map(([line]) => line)
}

describe("the marks", () => {
  const program = wholeProgram(contextOf(fakeRuntime(), camunda7))
  const running = commandsOf(program).filter(([, command]) => command.commands.length === 0)

  it("name the dialects of every command that runs", () => {
    expect(running.length).toBeGreaterThan(400)
    expect(unmarked(program)).toEqual([])
  })

  it("find a command that runs without one", () => {
    const planted = wholeProgram(contextOf(fakeRuntime(), camunda7))
    planted.command("raw").action(() => undefined)
    subcommand(planted, "marked", ["c7"]).action(() => undefined)
    expect(unmarked(planted)).toEqual(["pulse raw"])
  })

  it("name Camunda 7's REST API on every command, and Camunda 8's on ping, status, inspect, wait, auth login, status and logout and those that read none", () => {
    const marks = new Set(running.map(([, command]) => JSON.stringify(dialectsOf(command))))
    expect([...marks].sort()).toEqual(['["c7","c8"]', '["c7"]'])
    const both = running.filter(([, command]) => dialectsOf(command)?.includes("c8") === true)
    expect(both.map(([line]) => line).sort()).toEqual(BOTH)
  })

  it("leave the groups without one: a group runs no action", () => {
    const groups = commandsOf(program).filter(([, command]) => command.commands.length > 0)
    expect(groups.map(([line]) => line)).toEqual(
      expect.arrayContaining(["pulse config", "pulse auth", "pulse process-instance"]),
    )
    for (const [, group] of groups) expect(dialectsOf(group)).toBeUndefined()
  })
})

/** What a run of `argv` on `engine` did: its exit code, its output, its requests and stdin reads. */
async function runOn(engine: EngineAdapter, argv: readonly string[], stdin?: string) {
  const server = fakeServer()
    .on("GET", "/version", json({ version: "7.24.0" }))
    .on("GET", "/engine", json([{ name: "default" }]))
  const cluster = fakeCluster()
  const fetch: typeof globalThis.fetch = (input, init) =>
    asksCluster(input) ? cluster.fetch(input, init) : server.fetch(input, init)
  const env = engine.dialect === "c8" ? { PULSE_CLI_FLAVOR: "camunda8" } : {}
  const fake = fakeRuntime({ fetch, env, ...(stdin === undefined ? {} : { stdin }) })
  let stdinReads = 0
  const runtime: FakeRuntime = {
    ...fake,
    readStdin: () => {
      stdinReads += 1
      return fake.readStdin()
    },
  }
  const state: CliState = { argv }
  const context = contextOf(runtime, engine, state)
  let code = 0
  try {
    const args = normalizeArgv(argv, (name) => hasSubcommands(context.catalog, name))
    await createProgram(args, context).parseAsync(args, { from: "user" })
  } catch (error) {
    code = await reportError(error, argv, runtime, state)
  }
  const stdout = runtime.stdout.text()
  const stderr = runtime.stderr.text()
  const requests = server.requests.length + cluster.requests.length
  return { code, stdout, stderr, requests, stdinReads, runtime }
}

function errorOf(stderr: string): Record<string, unknown> {
  const lines = stderr.trim().split("\n")
  return (JSON.parse(lines.at(-1) ?? "") as { error: Record<string, unknown> }).error
}

const C7_API = "the Camunda 7 REST API (Camunda 7, CIB seven, Operaton)"
const C8_API = "Camunda 8's Orchestration Cluster REST API"
const HINT =
  "Choose a profile of an engine it runs on with --profile or PULSE_CLI_PROFILE, or give that engine's --url and --flavor."

describe("a command on an engine of a dialect it does not serve", () => {
  it.each([
    [["process-instance", "list"], "pulse process-instance list"],
    [["api", "GET", "/version"], "pulse api"],
    [["advance", "abc"], "pulse advance"],
    [["retry", "abc"], "pulse retry"],
  ])(
    "refuses %j on a cluster with DIALECT_NOT_SERVED, exit 3, sending nothing",
    async (argv, line) => {
      const result = await runOn(camunda8, argv)
      expect(result).toMatchObject({ code: 3, stdout: "", requests: 0 })
      expect(errorOf(result.stderr)).toEqual({
        code: "DIALECT_NOT_SERVED",
        exitCode: 3,
        message: `${line} runs on engines of ${C7_API}, and the engine of this run speaks ${C8_API}: nothing was sent.`,
        hint: HINT,
      })
    },
  )

  it.each([
    [["process-instance", "list", "--auth-password-stdin", "--auth-user", "demo"]],
    [["api", "POST", "/process-instance", "--body", "-"]],
    [["process-definition", "start", "invoice", "--body", "-"]],
  ])("refuses %j before reading stdin", async (argv) => {
    const result = await runOn(camunda8, argv, '{"secret":"pa55"}\n')
    expect(result).toMatchObject({ code: 3, requests: 0, stdinReads: 0 })
    expect(errorOf(result.stderr)).toMatchObject({ code: "DIALECT_NOT_SERVED" })
  })

  it("refuses plan-migration before it writes the plan file", async () => {
    const argv = ["plan-migration", "invoice", "1", "2", "--plan-file", "plan.migration.json"]
    const result = await runOn(camunda8, argv)
    expect(result).toMatchObject({ code: 3, requests: 0 })
    expect(
      [...result.runtime.files.keys()].some((path) => path.endsWith("plan.migration.json")),
    ).toBe(false)
  })

  it("still prints help, which runs no command", async () => {
    for (const argv of [
      ["ping", "--help"],
      ["help", "ping"],
    ]) {
      const result = await runOn(camunda8, argv)
      expect(result).toMatchObject({ code: 0, requests: 0 })
      expect(result.stdout).toContain("Usage: pulse ping")
    }
  })

  it("leaves a command on an engine of its dialect to run", async () => {
    const result = await runOn(camunda7, ["ping", "-o", "json"])
    expect(result).toMatchObject({ code: 0, requests: 2 })
  })

  it.each([
    [["ping"]],
    [["config", "show"]],
    [["commands"]],
    [["describe", "inspect"]],
    [["guide"]],
  ])("runs %j on a cluster", async (argv) => {
    const result = await runOn(camunda8, [...argv, "-o", "json"])
    expect(result.code, result.stderr).toBe(0)
  })
})

describe("the adapter of a command that serves one dialect", () => {
  it("is the run's, of that dialect, and an engine of another one a bug of pulse", () => {
    expect(servedBy(camunda7, "c7")).toBe(camunda7)
    expect(servedBy(camunda8, "c8")).toBe(camunda8)
    expect(() => servedBy(camunda8, "c7")).toThrow(
      "An engine of Camunda 8's Orchestration Cluster REST API reached a command of the Camunda 7 REST API (Camunda 7, CIB seven, Operaton), so nothing was sent.",
    )
  })
})

describe("a command without a mark", () => {
  it("runs on no engine: a bug of pulse, never a request", async () => {
    const runtime = fakeRuntime()
    const state: CliState = { argv: ["raw"] }
    const program = createProgram(["raw"], contextOf(runtime, camunda7, state))
    let ran = false
    program.command("raw").action(() => {
      ran = true
    })
    const error = await program
      .parseAsync(["raw"], { from: "user" })
      .catch((caught: unknown) => caught)
    expect(ran).toBe(false)
    expect(await reportError(error, ["raw"], runtime, state)).toBe(1)
    expect(errorOf(runtime.stderr.text())).toMatchObject({
      code: "INTERNAL",
      message: "pulse raw names no API it runs on, so nothing was sent.",
    })
  })
})
