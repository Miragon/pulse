import { execFile } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import type { Fixture } from "../fixtures/fixture.ts"
import { CONNECTORS } from "../src/page.config.ts"
import { DESK_TOOLS, deskAnswer, startSupportDesk } from "./support-desk.ts"
import { type FakeMcpServer, startFakeMcpServer } from "./fake-mcp-server.ts"
import { copyOfPage } from "./page-copy.ts"
import { recordingOf } from "./recordings.ts"

/**
 * A page over two connectors for the tests, made as a copy of the `connector` page that reads a
 * second support desk beside the example's, the same tool on each (the template's stand-in twice,
 * test/support-desk.ts, each answering its own numbers): its CONNECTORS adds the second desk, its
 * reads one read of that desk's queue now (`readNow` naming the second connector), and its
 * `src/data/other-recorded-reads.ts` what a recording keeps of that desk's tool. `pnpm record`
 * records it in that copy against both desks, so what the tests replay is what the recorder
 * writes. The tests of it run while the copy keeps the example (its recording,
 * `fixtures/first-line.json`, with its reads) and reads no connector beside its own: a copy that
 * reads connectors of its own holds its page to its own recordings (test/fixtures.test.ts).
 */

/** The page's own connector in the copy, the example's. */
export const OWN_DESK = "Support desk"
/** The second connector: its id in CONNECTORS, its name and its tools. */
export const SECOND_DESK = {
  id: "second",
  name: "Second desk",
  tools: DESK_TOOLS.map((tool) => tool.name),
} as const
/** The page's key in the copy, the example's queue. */
export const KEY = "first-line"
/** The second desk's credentials, as its variables set them. */
export const SECOND_TOKEN = "second-desk-token-3b91f0"
export const SECOND_KEY = "second-desk-key-7d24aa"

/**
 * Whether the two desks' page can be made here: the copy keeps the `connector` example, its
 * recording of the example's queue, and its page reads its own connector alone.
 */
export const TWO_DESKS =
  recordingOf("connector")?.page === KEY && Object.keys(CONNECTORS).length === 1

/** How the second desk answers: other numbers than the example's, the open tickets 12. */
export function secondAnswer(args: unknown): Record<string, unknown> {
  return { ...(deskAnswer(args) as object), queueName: "Second-line support", open: 12 }
}

/**
 * Replaces `from` in `file` of `dir` by `to`, failing where the file no longer holds it: each
 * `from` is a declaration's head, whatever the layout of the rest.
 */
function edit(dir: string, file: string, from: RegExp, to: string): void {
  const at = path.join(dir, file)
  const text = readFileSync(at, "utf8")
  if (!from.test(text)) throw new Error(`${file} no longer matches ${String(from)}`)
  writeFileSync(at, text.replace(from, to))
}

/** What the copy's recording keeps of the second desk's tool: the example's read of it. */
const SECOND_RECORDED_READS = `import type { RecordedRead } from "@miragon/pulse-widget-shell/widgets"
import type { OtherToolName } from "../page.config.ts"
import { CONNECTOR_RECORDED_READS } from "./connector-recorded-reads.ts"

export const OTHER_RECORDED_READS = {
  desk_tickets_per_day: CONNECTOR_RECORDED_READS.desk_tickets_per_day,
} satisfies Record<OtherToolName, RecordedRead>
`

/**
 * A copy of the page's sources set to the two desks: `parts` of the template's, as
 * {@link copyOfPage} takes them.
 */
export function twoDeskCopy(parts?: readonly string[]): string {
  const dir = copyOfPage(parts)
  const config = "src/page.config.ts"
  edit(dir, config, /(export const VARIANT: Variant = )"[^"]*"/, '$1"connector"')
  edit(dir, config, /(export const PAGE_KEY = )"[^"]*"/, `$1"${KEY}"`)
  edit(dir, config, /(export const CONNECTOR_NAME = )"[^"]*"/, `$1"${OWN_DESK}"`)
  edit(
    dir,
    config,
    /,?\n(\} as const satisfies Readonly<Record<string, Connector>>)/,
    `,\n  ${SECOND_DESK.id}: { name: "${SECOND_DESK.name}", server: "own", tools: ` +
      `${JSON.stringify(SECOND_DESK.tools)} },\n$1`,
  )
  edit(
    dir,
    "src/data/connector-reads.ts",
    /export const CONNECTOR_READS = \{/,
    `$&\n  second: (reader: Reader, key: string) => readNow(reader, key, "${SECOND_DESK.name}"),`,
  )
  writeFileSync(path.join(dir, "src/data/other-recorded-reads.ts"), SECOND_RECORDED_READS)
  return dir
}

/** `pnpm record -- <args>` in `dir` with `env` and no MCP_TOKEN of the shell: code and output. */
export async function record(dir: string, args: readonly string[], env: Record<string, string>) {
  const run = promisify(execFile)(process.execPath, ["scripts/record.ts", ...args], {
    cwd: dir,
    env: { ...process.env, MCP_TOKEN: "", ...env },
  })
  return run.then(
    ({ stdout, stderr }) => ({ code: 0, printed: stdout + stderr }),
    (error: { code?: number; stdout?: string; stderr?: string }) => ({
      code: error.code,
      printed: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    }),
  )
}

/** The recording the copy in `dir` wrote, if any. */
export function writtenIn(dir: string): Fixture {
  return JSON.parse(readFileSync(path.join(dir, "fixtures", `${KEY}.json`), "utf8")) as Fixture
}

/** How the second desk answers a call: by its arguments and the request's headers. */
type DeskAnswer = (args: unknown, headers: Readonly<Record<string, string>>) => unknown

/** The two desks on loopback: the example's, and the second as `answer` has it answer. */
export async function startDesks(
  options: { readonly answer?: DeskAnswer; readonly writes?: readonly string[] } = {},
): Promise<{ own: FakeMcpServer; second: FakeMcpServer; close: () => Promise<void> }> {
  const own = await startSupportDesk()
  const answer = options.answer ?? secondAnswer
  const second = await startFakeMcpServer({
    tools: SECOND_DESK.tools,
    writes: options.writes,
    answer: (_name, args, headers) => answer(args, headers),
  })
  const close = async () => {
    await Promise.all([own.close(), second.close()])
  }
  return { own, second, close }
}

/** The variables of a run against `desks`: the page's own at MCP_URL, the second by its id. */
export function desksEnv(desks: { own: FakeMcpServer; second: FakeMcpServer }) {
  return {
    MCP_URL: desks.own.url,
    MCP_URL_SECOND: desks.second.url,
    MCP_TOKEN_SECOND: SECOND_TOKEN,
    MCP_HEADER_SECOND__X_API_KEY: SECOND_KEY,
  }
}
