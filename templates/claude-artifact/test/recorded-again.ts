import { isDeepStrictEqual } from "node:util"
import {
  createPageReader,
  playRecording,
  recordToolCalls,
  type RecordedToolCall,
} from "@miragon/pulse-widget-shell/widgets"
import { ownConnectorCaller, pageOf, variantOf, type Fixture } from "../fixtures/fixture.ts"
import { variantReads } from "../src/data/page-reads.ts"
import { CONNECTOR_NAME, VARIANT_TOOLS } from "../src/page.config.ts"

/**
 * A recording recorded again from itself, as `pnpm record -- --from` records it in a page of its
 * variant, for the tests of the recordings: the reads of its variant through the page's reader,
 * a read that names the page's connector recorded as the page's own, as the recorder records it.
 */

/** The tools a recording's variant calls, and so the ones its replay answers. */
export const toolsOf = (fixture: Fixture) => VARIANT_TOOLS[variantOf(fixture)]

/**
 * `fixture` recorded again from itself: its free text kept only where the recording says it kept
 * it (`keepText`, written by `pnpm record -- --keep-text`).
 */
export async function recordedAgain(fixture: Fixture) {
  const { reads, recorded } = await variantReads(variantOf(fixture))
  const played = playRecording(fixture, { tools: toolsOf(fixture), connector: CONNECTOR_NAME })
  const again = recordToolCalls(played.callTool, {
    reads: recorded,
    keepText: fixture.keepText === true,
  })
  const reader = createPageReader(ownConnectorCaller(again.callTool, CONNECTOR_NAME), played)
  for (const read of Object.values(reads)) await read(reader, pageOf(fixture))
  return again
}

const byCall = (call: RecordedToolCall) => `${call.tool} ${JSON.stringify(call.arguments)}`
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value ?? null))

/** The calls, by tool and arguments, that recording `fixture` again changes, adds or drops. */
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
