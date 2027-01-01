/**
 * Drift protection between the docs and the real command line: every `pulse` command of the core
 * guide, of the README and of every page of docs/ (the guide topics; each page in order on its own
 * fake engine) and every example of every operation must run in the CLI with exit code 0
 * (examples with --dry-run, whose preview must show the method and path of the operation).
 * src/cli/command-lines.test.ts checks them against the catalog; this test runs them.
 */

import { describe, expect, it, vi } from "vitest"
import { DOC_PAGES } from "../../test/support/doc-pages.js"
import { instancesWorld } from "../../test/support/cluster-inspection.js"
import { asksCluster, fakeCluster } from "../../test/support/fake-cluster.js"
import {
  CONFIG_PATH,
  execute,
  type FakeRuntime,
  fakeRuntime,
  MANY_RUNS,
} from "../../test/support/fake-runtime.js"
import { SECOND_NAME } from "../../test/support/package-bins.js"
import { WorkflowEngine } from "../../test/support/workflow-engine.js"
import { loadCatalog } from "../catalog/catalog.js"
import type { OperationSpec } from "../catalog/types.js"
import { examplesFor } from "../docs/examples.js"
import { GUIDE } from "../docs/guide.js"
import { commandWords } from "../docs/text.js"
import { CLI_NAME } from "../util.js"
import { run } from "./run.js"

const catalog = loadCatalog()

const SHELL_OPERATORS = new Set(["|", "||", "&&", ";", ">", ">>", "<", "2>"])

/** Shell words without their single quotes, as the shell passes them. */
function shellWords(line: string): string[] {
  return commandWords(line).map((word) => word.replaceAll("'", ""))
}

function cliSegments(words: readonly string[], program: string): string[][] {
  const segments: string[][] = [[]]
  for (const word of words) {
    if (SHELL_OPERATORS.has(word)) segments.push([])
    else segments.at(-1)?.push(word)
  }
  return segments.filter((segment) => segment[0] === program)
}

/**
 * `pulse` commands in the shell code blocks (```sh, or ```sh [label] in a VitePress code group)
 * of markdown, split at shell operators. Other blocks hold transcripts and syntax summaries.
 */
function fencedCommands(markdown: string, program = CLI_NAME): string[][] {
  const commands: string[][] = []
  let fence: string | undefined
  for (const line of markdown.split("\n")) {
    if (line.startsWith("```")) fence = fence === undefined ? line.slice(3) : undefined
    else if (fence !== undefined && /^sh(?: \[.*\])?$/.test(fence)) {
      commands.push(...cliSegments(shellWords(line), program))
    }
  }
  return commands
}

/** A BPMN file with one executable process named like the file (`invoice.bpmn` → `invoice`). */
function processXml(path: string): string {
  const key = (path.split("/").at(-1) ?? path).replace(/\.bpmn$/, "")
  return `<bpmn:definitions><bpmn:process id="${key}" isExecutable="true" /></bpmn:definitions>`
}

function contentOf(path: string): string {
  if (path.endsWith(".json")) return "{}"
  return path.endsWith(".bpmn") ? processXml(path) : "<x/>"
}

/** Files the command lines refer to (`invoice.bpmn`, `@start.json`), with minimal content. */
function referencedFiles(words: readonly string[]): Record<string, string> {
  const paths = words
    .map((word) => word.replace(/^@/, ""))
    .filter((word) => /\.(?:json|bpmn|dmn|form|pdf)$/.test(word))
  return Object.fromEntries(paths.map((path) => [path, contentOf(path)]))
}

/** Directories the documented `pulse deploy` lines deploy, each with one process. */
const DEPLOYED_DIRECTORIES = {
  "bpmn/invoice.bpmn": processXml("invoice.bpmn"),
  "src/main/resources/invoice.bpmn": processXml("invoice.bpmn"),
}

/**
 * Documented lines that exit with code 9 on purpose: the dev loop's `advance --wait` meets the
 * incident of the failing job (the next line retries it).
 */
const EXIT_9: ReadonlySet<string> = new Set([
  "pulse advance --business-key B-1 --var approved=true --wait",
])

/**
 * The config file a docs page starts with: its reader already has a default profile, so a profile
 * the page creates (`config set staging ...`) does not become the default of its later commands.
 */
const READER_CONFIG = {
  [CONFIG_PATH]: JSON.stringify({
    defaultProfile: "local",
    profiles: { local: { url: "http://localhost:8080/engine-rest" } },
  }),
}

/** The repository the documented commands run in (project files go to its root). */
const REPOSITORY = "/home/tester/repo"

/**
 * A runtime with the scripted fake engine of the workflow commands (lenient: every other request
 * gets `{}`, paged ones `[]`), whose job executor runs while the CLI sleeps, a Camunda 8 cluster
 * below `/v2` for the cluster's examples with one instance that ended, of the business key they
 * name, and the referenced files, in a repository whose token commands print a token.
 */
function documentedRuntime(
  words: readonly string[],
  files: Readonly<Record<string, string>> = {},
): FakeRuntime {
  const engine = new WorkflowEngine("approve", true)
  const cluster = fakeCluster(instancesWorld([{ key: "1", businessId: "B-1", at: 0, ended: true }]))
  return fakeRuntime({
    fetch: (input, init) => (asksCluster(input) ? cluster : engine).fetch(input, init),
    onSleep: () => {
      engine.tick()
    },
    stdin: "{}",
    cwd: REPOSITORY,
    dirs: [`${REPOSITORY}/.git`],
    commands: { stdout: "documented-token\n" },
    files: { ...DEPLOYED_DIRECTORIES, ...referencedFiles(words), ...files },
  })
}

/** Runs the command lines one after the other on `runtime`; returns the failed ones. */
async function failures(lines: readonly (readonly string[])[], runtime: FakeRuntime) {
  const failed: string[] = []
  for (const words of lines) {
    runtime.stdout.chunks.length = 0
    runtime.stderr.chunks.length = 0
    const result = await execute(run, words.slice(1), runtime)
    const expected = EXIT_9.has(words.join(" ")) ? 9 : 0
    if (result.code !== expected) failed.push(`${words.join(" ")}: ${result.stderr}`)
  }
  return failed
}

/** Method and URL of a dry-run preview: JSON, or the curl line of `-o table`. */
function previewOf(stdout: string): { method: string; url: string } {
  if (!stdout.startsWith("curl ")) return JSON.parse(stdout) as { method: string; url: string }
  const method = /-X ([A-Z]+)/.exec(stdout)?.[1] ?? "GET"
  return { method, url: /'(http[^']*)'/.exec(stdout)?.[1] ?? "" }
}

/** The path of an operation as a pattern: `{id}` matches one non-empty segment. */
function pathPattern(operation: OperationSpec): RegExp {
  const segments = operation.path
    .replace(/[.*+?^$()|[\]\\]/g, "\\$&")
    .replace(/\{[^}]+\}/g, "[^/]+")
  return new RegExp(`^/engine-rest${segments}$`)
}

/**
 * Runs the dry-run examples; returns those that fail or whose preview does not show the method
 * and path of their operation (a flag swallowed by another option would still exit with 0).
 */
async function previewFailures(examples: readonly (readonly [OperationSpec, readonly string[]])[]) {
  const runtime = documentedRuntime(examples.flatMap(([, words]) => words))
  const failed: string[] = []
  for (const [operation, words] of examples) {
    runtime.stdout.chunks.length = 0
    runtime.stderr.chunks.length = 0
    const result = await execute(run, words.slice(1), runtime)
    const preview = result.code === 0 ? previewOf(result.stdout) : undefined
    const matches =
      preview?.method === operation.method &&
      pathPattern(operation).test(new URL(preview.url).pathname)
    if (!matches) failed.push(`${words.join(" ")}: ${result.stdout}${result.stderr}`)
  }
  return failed
}

describe("documented command lines run in the CLI", () => {
  it("finds the pulse commands of fenced code blocks", () => {
    const markdown =
      "text pulse x\n```sh\necho '{}' | pulse guide && pulse ping -o 'json'\n```\n```text\npulse <group>\n```"
    expect(fencedCommands(markdown)).toEqual([
      ["pulse", "guide"],
      ["pulse", "ping", "-o", "json"],
    ])
    const codeGroup = "```sh [CI]\npulse status\n```\n```text [Claude Code]\n/pulse-cli:status\n```"
    expect(fencedCommands(codeGroup)).toEqual([["pulse", "status"]])
    expect(fencedCommands("```shell\npulse status\n```")).toEqual([])
    expect(fencedCommands("```sh\npulse-cli ping && pulse guide\n```", SECOND_NAME)).toEqual([
      ["pulse-cli", "ping"],
    ])
    expect(referencedFiles(["--body", "@a.json", "b.bpmn", "c.txt"])).toEqual({
      "a.json": "{}",
      "b.bpmn": processXml("b.bpmn"),
    })
  })

  it("runs the commands of the core guide in order", async () => {
    const page = fencedCommands(GUIDE)
    expect(page.length).toBeGreaterThan(0)
    expect(await failures(page, documentedRuntime(page.flat()))).toEqual([])
  })

  it.each(DOC_PAGES)("runs the commands of %s in order", async (_, text) => {
    const page = fencedCommands(text)
    // @bomb.sh/tab prints the scripts of `pulse completion` with console.log, past the runtime
    // (restoreMocks of vitest.config.ts puts it back)
    vi.spyOn(console, "log").mockImplementation(() => undefined)
    expect(await failures(page, documentedRuntime(page.flat(), READER_CONFIG))).toEqual([])
  })

  it("runs nothing under the second name, which these checks would skip", () => {
    const pages = [["the core guide", GUIDE] as const, ...DOC_PAGES]
    const unchecked = pages.flatMap(([name, text]) =>
      fencedCommands(text, SECOND_NAME).map((words) => `${name}: ${words.join(" ")}`),
    )
    expect(unchecked).toEqual([])
  })

  it("finds the commands of the README and the docs pages", () => {
    const documented = DOC_PAGES.flatMap(([, text]) => fencedCommands(text))
    expect(documented.length).toBeGreaterThan(40)
  })

  it(
    "runs every example of every operation with --dry-run, previewing its request",
    MANY_RUNS,
    async () => {
      const examples = catalog.operations.flatMap((operation) =>
        examplesFor(operation, catalog.schemas).map(
          (example) => [operation, [...shellWords(example), "--dry-run"]] as const,
        ),
      )
      expect(examples.length).toBeGreaterThan(catalog.operations.length)
      expect(await previewFailures(examples)).toEqual([])
    },
  )

  it("notices an example whose preview does not match its operation", async () => {
    const list = catalog.operations.find((operation) => operation.operationId === "getTasks")!
    const count = catalog.operations.find((operation) => operation.operationId === "getTasksCount")!
    const words = ["pulse", "task", "count", "--dry-run"]
    expect(await previewFailures([[count, words]])).toEqual([])
    expect(await previewFailures([[list, words]])).toHaveLength(1)
    const table = ["pulse", "task", "delete", "t1", "--dry-run", "-o", "table"]
    const remove = catalog.operations.find((operation) => operation.operationId === "deleteTask")!
    expect(await previewFailures([[remove, table]])).toEqual([])
  })

  it("reports the command lines that fail", async () => {
    const lines = [
      ["pulse", "task", "list", "--no-such-flag"],
      ["pulse", "guide"],
    ]
    expect(await failures(lines, documentedRuntime([]))).toEqual([
      `pulse task list --no-such-flag: ${JSON.stringify({
        error: {
          code: "USAGE",
          exitCode: 2,
          message: 'Unknown option "--no-such-flag"',
          hint: 'Run "pulse task list --help" for the usage.',
        },
      })}\n`,
    ])
  })
})
