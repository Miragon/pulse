import { Command, Option } from "commander"
import { describe, expect, it } from "vitest"
import { fakeRuntime } from "../../test/support/fake-runtime.js"
import { EXIT_CODES } from "../errors.js"
import {
  commandPath,
  examplesText,
  exitCodeLines,
  helpConfiguration,
  outputConfiguration,
  ROOT_DESCRIPTION,
  rootFooter,
  setHelpTerm,
} from "./help.js"

describe("commandPath", () => {
  it("joins the names from the root", () => {
    const root = new Command("pulse")
    const group = root.command("task")
    const leaf = group.command("list")
    expect(commandPath(root)).toBe("pulse")
    expect(commandPath(leaf)).toBe("pulse task list")
  })
})

describe("helpConfiguration", () => {
  it("shows registered help terms instead of the flags", () => {
    const command = new Command("x").configureHelp(helpConfiguration())
    const plain = new Option("--plain", "Plain.")
    const termed = new Option("--skip", "Skip.")
    setHelpTerm(termed, "--[no-]skip")
    command.addOption(plain).addOption(termed)
    const help = command.helpInformation()
    expect(help).toContain("\n  --plain      Plain.\n  --[no-]skip  Skip.\n")
  })

  it("builds the usage line from the command path and the usage without aliases", () => {
    const root = new Command("pulse").configureHelp(helpConfiguration())
    const leaf = root.command("task").command("list").alias("get-tasks").usage("[options]")
    expect(leaf.createHelp().commandUsage(leaf)).toBe("pulse task list [options]")
    const bare = root.command("bare").helpOption(false)
    expect(bare.createHelp().commandUsage(bare)).toBe("pulse bare")
  })
})

describe("outputConfiguration", () => {
  it("writes help to stdout, never errors, without colors", () => {
    const runtime = fakeRuntime()
    const output = outputConfiguration(runtime)
    output.writeOut?.("out ")
    output.writeErr?.("err")
    output.outputError?.("error: x", () => {
      throw new Error("must not be called")
    })
    expect(runtime.stdout.text()).toBe("out err")
    expect(runtime.stderr.text()).toBe("")
    expect(output.getOutHasColors?.()).toBe(false)
    expect(output.getErrHasColors?.()).toBe(false)
  })

  it("uses the terminal width, else 80 columns", () => {
    expect(outputConfiguration(fakeRuntime()).getOutHelpWidth?.()).toBe(80)
    const tty = outputConfiguration(fakeRuntime({ stdoutTTY: true, columns: 132 }))
    expect(tty.getOutHelpWidth?.()).toBe(132)
    expect(tty.getErrHelpWidth?.()).toBe(132)
    expect(outputConfiguration(fakeRuntime({ stdoutTTY: true })).getOutHelpWidth?.()).toBe(80)
  })
})

describe("examples", () => {
  it("renders an Examples section after a blank line, nothing without examples", () => {
    expect(examplesText([])).toBe("")
    expect(examplesText(["pulse task list", "pulse task get t1"])).toBe(
      "\nExamples:\n  $ pulse task list\n  $ pulse task get t1",
    )
  })
})

describe("root help texts", () => {
  it("ends the root description with the commands to start with", () => {
    expect(ROOT_DESCRIPTION.split("\n").slice(1)).toEqual([
      "",
      "The REST API root defaults to http://localhost:8080/engine-rest; set it with --url, PULSE_CLI_URL or a profile (pulse config set).",
      "",
      "Basic auth: --auth-user <name> with the password piped into --auth-password-stdin, PULSE_CLI_USERNAME and PULSE_CLI_PASSWORD, or a profile (pulse config set <profile> --auth basic --auth-user <name> --auth-password-env <VAR>).",
      "",
      'OAuth: a person runs "pulse auth login --profile <name>" once in a terminal; commands then refresh the token on their own.',
      "",
      "Bearer token from elsewhere (SSO tooling, a CI secret): PULSE_CLI_TOKEN, --auth-token-stdin or a profile (pulse config set <profile> --auth bearer --auth-token-env <VAR>); PULSE_CLI_TOKEN_COMMAND names a command that prints one (pulse guide auth).",
      "",
      "Every write pulse sends is noted in a log on this machine, without its values; PULSE_CLI_WRITE_LOG names the file, or off to keep none (pulse guide config).",
      "",
      "Get started:",
      "  pulse ping                        check the connection to the engine",
      "  pulse commands                    list the API groups",
      "  pulse commands --search <text>    find a command",
      "  pulse describe <group> <command>  options, body, responses, examples",
      "  pulse inspect <id>                where an instance waits and why",
      "  pulse status                      incidents, jobs and workers at a glance",
      "  pulse guide                       usage guide for agents (markdown)",
    ])
  })

  it("introduces pulse and the first commands to run", () => {
    expect(ROOT_DESCRIPTION).toMatch(/^AI-first command line interface for the Camunda 7 REST API/)
    for (const start of ["pulse ping", "pulse commands", "pulse describe", "pulse guide"]) {
      expect(ROOT_DESCRIPTION).toContain(`\n  ${start} `)
    }
    expect(ROOT_DESCRIPTION).toContain("http://localhost:8080/engine-rest")
  })

  it("lists every exit code once, in order, with its meaning", () => {
    const lines = exitCodeLines()
    const entries = lines.filter((line) => /^ {2}\d/.test(line))
    expect(entries.map((line) => Number(line.trim().split(" ")[0]))).toEqual(
      Object.values(EXIT_CODES).toSorted((left, right) => left - right),
    )
    expect(lines).toEqual([
      "  0  success",
      "  1  internal error",
      "  2  usage error, invalid body (VALIDATION), READ_ONLY, CONFIRMATION_REQUIRED",
      "  3  configuration error, an HTTP redirect (wrong --url), DIALECT_NOT_SERVED",
      "  4  not authenticated or authorized (401, 403), LOGIN_REQUIRED, LOGIN_FAILED,",
      "     TOKEN_EXPIRED",
      "  5  not found (404)",
      "  6  other 4xx: the engine rejected the request",
      "  7  engine error (5xx), also the token endpoint's 5xx",
      "  8  network error or timeout, RETRY_LATER (the token endpoint's 429, 408, 425)",
      "  9  the process did not reach the expected state (WAIT_TIMEOUT, INCIDENT,",
      "     INSTANCE_ENDED, JOB_FAILED, CHECK_FAILED)",
    ])
  })

  it("ends the root help with the next steps and the exit codes", () => {
    expect(rootFooter()).toBe(
      [
        "",
        'Run "pulse <group> --help" for the commands of a group and',
        '"pulse <group> <command> --help" for the options of a command.',
        "",
        "Exit codes:",
        ...exitCodeLines(),
      ].join("\n"),
    )
  })

  it("keeps the root help texts within 80 columns", () => {
    const lines = [...ROOT_DESCRIPTION.split("\n").slice(12), ...rootFooter().split("\n")]
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(80)
  })
})
