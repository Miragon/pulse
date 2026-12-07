import { vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import type { Camunda8Case, ErrorPathCase } from "./error-cases-c8.js"
import type { ToolCase } from "./tool-cases-c8.js"
import { c8SentLines, type LoopbackServer } from "./fake-c8-cluster.js"
import { modelResult } from "./goldens.js"

/**
 * How error-paths-c8.golden.test.ts makes a golden: the server over one Camunda 8 profile and the
 * board that names it, each probe a tool call under the clock the test holds, and what it gives.
 */

/** The C8 adapter's calls, as its goldens name them. */
export type AdapterCall = "describeEngine" | "listDefinitions" | `getInstanceDetail ${string}`

export interface Probe {
  readonly tool: string
  readonly arguments: Readonly<Record<string, unknown>>
  /** Seconds after the first call, where a case moves the clock. */
  readonly atSecond?: number
  /** The adapter's call whose failure (or none) this probe's must equal. */
  readonly matches?: AdapterCall
}

export interface Engine extends LoopbackServer {
  /** The profile's url: the REST root, or what a case gets wrong of it. */
  readonly url: string
}

/** A profile's sign-in and the secret variables it names, with their values. */
export interface SignIn {
  readonly auth: Readonly<Record<string, unknown>>
  readonly secrets: Readonly<Record<string, string>>
}

export interface PinnedCase {
  readonly name: ErrorPathCase | Camunda8Case | ToolCase
  readonly engine: () => Promise<Engine>
  readonly signIn?: (origin: string) => SignIn
  /** The profile's deadline in ms, the server's own (60000) when absent. */
  readonly timeout?: number
  readonly probes?: readonly Probe[]
}

export const ENGINE = "c8"
export const BOARD = "cluster"
export const CLOCK_START = Date.parse("2026-11-15T09:00:00.000Z")

/** One engine, one tile: the instances of the world's process. */
export const BOARD_FILE = {
  schemaVersion: 1,
  title: "Cluster",
  engines: [ENGINE],
  rows: [
    {
      row: [
        { widget: "instanceList", props: { title: "Orders", filter: { process: "pulse-order" } } },
      ],
    },
  ],
}

export const board = (atSecond?: number, matches: AdapterCall = "describeEngine"): Probe => ({
  tool: "engine_open_cockpit",
  arguments: { view: "board", board: BOARD },
  matches,
  ...(atSecond === undefined ? {} : { atSecond }),
})

/** The board as the view renders it: its engine's state, a failure's message with its hint. */
interface BoardView {
  readonly engines: ReadonlyArray<{ state: string; failure?: { code: string } }>
}

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

/** What a probe gives: a board's facts and view, any other tool's result as the model reads it. */
function outcomeOf(probe: Probe, result: Awaited<ReturnType<BootedServer["client"]["callTool"]>>) {
  if (probe.tool !== "engine_open_cockpit") {
    // A tool error leads with its failure's kind (`[misconfigured]`); a code of the server's own
    // (`[UNKNOWN_INSTANCE]`, its words for an instance the engine answers none of) is no failure.
    const failure =
      result.isError === true ? (/^\[([a-z]\w*)\]/.exec(textOf(result))?.[1] ?? null) : null
    return { failure, result: modelResult(result) }
  }
  const view = (result.structuredContent as { start: { data: BoardView } }).start.data
  const engine = view.engines[0]
  return {
    failure: engine.state === "failed" ? (engine.failure?.code ?? null) : null,
    facts: textOf(result).split("\n"),
    board: view,
  }
}

/** The server over one Camunda 8 profile and the board in `boardsDir` that names it. */
export function bootOver(
  boardsDir: string,
  profile: Record<string, unknown>,
  secrets: Readonly<Record<string, string>> = {},
) {
  return bootServer({
    env: {
      ENGINE_BASE_URL: undefined,
      ENGINES_JSON: JSON.stringify({ profiles: { [ENGINE]: profile } }),
      ENGINE_BOARDS_DIR: boardsDir,
      ...secrets,
    },
  })
}

/** A case's golden: its profile, its secrets and what each probe gave, with the requests sent. */
export async function goldenOf(
  { name, engine: start, signIn, timeout, probes }: PinnedCase,
  boardsDir: string,
) {
  const engine = await start()
  const { auth, secrets } = signIn?.(engine.origin) ?? { auth: undefined, secrets: {} }
  const profile = {
    url: engine.url,
    flavor: "camunda8",
    ...(auth === undefined ? {} : { auth }),
    ...(timeout === undefined ? {} : { timeout }),
  }
  try {
    const server = await bootOver(boardsDir, profile, secrets)
    try {
      const results = []
      for (const probe of probes ?? [board()]) {
        vi.setSystemTime(CLOCK_START + (probe.atSecond ?? 0) * 1000)
        engine.requests.length = 0
        const result = await server.client.callTool({
          name: probe.tool,
          arguments: { ...probe.arguments },
        })
        results.push({ ...probe, ...outcomeOf(probe, result), sent: c8SentLines(engine.requests) })
      }
      return { case: name, profile, secrets, probes: results }
    } finally {
      await server.close()
    }
  } finally {
    await engine.close()
  }
}
