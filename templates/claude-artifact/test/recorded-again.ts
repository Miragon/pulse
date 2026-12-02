import { isDeepStrictEqual } from "node:util"
import {
  createPageReader,
  playRecording,
  recordToolCalls,
  type RecordedToolCall,
} from "@miragon/pulse-widget-shell/widgets"
import { ownConnectorCaller, pageOf, variantOf, type Fixture } from "../fixtures/fixture.ts"
import { replayOptionsOf } from "../fixtures/replay.ts"
import {
  ownConnectorOf,
  PAGE_CONNECTORS,
  recordedReadsOf,
  type PageConnector,
} from "../scripts/connectors.ts"
import { variantReads } from "../src/data/page-reads.ts"
import { VARIANT_TOOLS } from "../src/page.config.ts"

/**
 * A recording recorded again from itself, as `pnpm record -- --from` records it in a page of its
 * variant, for the tests of the recordings: the reads of its variant through the page's reader,
 * a read that names the page's connector recorded as the page's own and one of another connector
 * of CONNECTORS under that connector's name, each kept as its recorded reads say, as the recorder
 * records them.
 */

/** The tools a recording's variant calls, and so the ones its replay answers. */
export const toolsOf = (fixture: Fixture) => VARIANT_TOOLS[variantOf(fixture)]

/**
 * The page's connectors as a recording of `fixture`'s variant reads them: CONNECTORS of
 * src/page.config.ts, the page's own with the tools of that variant.
 */
export function connectorsOf(fixture: Fixture): readonly PageConnector[] {
  const own = ownConnectorOf(PAGE_CONNECTORS)
  return PAGE_CONNECTORS.map((each) => (each === own ? { ...own, tools: toolsOf(fixture) } : each))
}

/**
 * `fixture` replayed as `pnpm dev` replays it (fixtures/replay.ts): each connector with the tools
 * the page declares on it, a call of another refused as the runtime refuses it.
 */
export function replayOf(fixture: Fixture) {
  const byId = Object.fromEntries(connectorsOf(fixture).map((each) => [each.id, each]))
  return playRecording(fixture, replayOptionsOf(new URLSearchParams(), byId))
}

/**
 * `fixture` recorded again from itself: its free text kept only where the recording says it kept
 * it (`keepText`, written by `pnpm record -- --keep-text`).
 */
export async function recordedAgain(fixture: Fixture) {
  const { reads, ...recorded } = await variantReads(variantOf(fixture))
  const connectors = connectorsOf(fixture)
  const played = replayOf(fixture)
  const again = recordToolCalls(played.callTool, {
    ...recordedReadsOf(recorded, connectors),
    keepText: fixture.keepText === true,
  })
  const own = ownConnectorOf(connectors)
  const others = connectors.filter((each) => each !== own).map(({ name }) => name)
  const reader = createPageReader(ownConnectorCaller(again.callTool, own.name, others), played)
  for (const read of Object.values(reads)) await read(reader, pageOf(fixture))
  return again
}

/** A call by its tool, the connector it names where it is not the page's own, and its arguments. */
const byCall = ({ tool, connector, arguments: args }: RecordedToolCall) =>
  `${tool}${connector === undefined ? "" : ` on ${connector}`} ${JSON.stringify(args)}`
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null))

/**
 * The calls, by tool, connector and arguments, that recording `fixture` again changes, adds or
 * drops.
 */
export async function changedCalls(fixture: Fixture): Promise<string[]> {
  const { calls } = await recordedAgain(fixture)
  const keys = new Set([...fixture.calls, ...calls].map(byCall))
  const callOf = (list: readonly RecordedToolCall[], key: string) =>
    asJson(list.find((call) => byCall(call) === key))
  return [...keys].filter(
    (key) => !isDeepStrictEqual(callOf(fixture.calls, key), callOf(calls, key)),
  )
}

/** `fixture` with `change` applied to the structured answer of each call of `tool`. */
export function planted<T>(fixture: Fixture, tool: string, change: (answer: T) => T): Fixture {
  const calls = fixture.calls.map((call) =>
    call.tool === tool
      ? { ...call, result: { structuredContent: change(call.result.structuredContent as T) } }
      : call,
  )
  return { ...fixture, calls }
}
