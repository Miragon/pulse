import type { PlayRecordingOptions } from "@miragon/pulse-widget-shell/widgets"
import { CONNECTORS, type Connector } from "../src/page.config.ts"

/** The id of the page's own connector in CONNECTORS. */
const OWN = "page"

/**
 * How `pnpm dev` and `pnpm shot` replay the page's recording (fixtures/dev.tsx, widget-shell's
 * `playRecording`), from the page's address `params`: each connector of `connectors` (default
 * CONNECTORS of src/page.config.ts) by its name with the tools the page declares on it, so a call
 * of another refuses as the runtime refuses it; `?fail=` the failures, a tool's name, a page error
 * code or both joined by a colon, each on the page's own connector, or on another where its id and
 * a slash come first (`?fail=crm/needs_reauth`, `?fail=crm/crm_deals_per_day`); `?delay=` how
 * long each answer takes, in ms.
 */
export function replayOptionsOf(
  params: URLSearchParams,
  connectors: Readonly<Record<string, Pick<Connector, "name" | "tools">>> = CONNECTORS,
): PlayRecordingOptions {
  const entries = params.get("fail")?.split(",").filter(Boolean) ?? []
  /** The entries of `?fail=` that fail on connector `id`, without its id. */
  const failOf = (id: string) =>
    entries.flatMap((entry) => {
      const slash = entry.indexOf("/")
      const on = slash < 0 ? OWN : entry.slice(0, slash)
      return on === id ? [entry.slice(slash + 1)] : []
    })
  const own = connectors[OWN]
  if (own === undefined) throw new Error("CONNECTORS of src/page.config.ts names no page")
  const others = Object.entries(connectors).filter(([id]) => id !== OWN)
  return {
    fail: failOf(OWN),
    delayMs: Number(params.get("delay") ?? 0),
    tools: own.tools,
    connector: own.name,
    connectors: Object.fromEntries(
      others.map(([id, { name, tools }]) => [name, { tools, fail: failOf(id) }]),
    ),
  }
}
