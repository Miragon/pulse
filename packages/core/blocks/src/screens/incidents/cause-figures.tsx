import { CountFigure, formatCount, type Count } from "@miragon/pulse-ui"
import type { CauseListsData } from "@miragon/pulse-screens"
import type { CausesWords } from "../../messages/causes-words.js"

/** A count and its bound as the kit formats it: `≥ n` where a read or a count stopped. */
function boundOf(count: number, atLeast: boolean | undefined): Count {
  return atLeast === true ? { atLeast: count } : count
}

/** A count and its bound in words: `1,234`, `≥ 2,000`. */
export function countText(count: number, atLeast: boolean | undefined): string {
  return formatCount(boundOf(count, atLeast))
}

/**
 * A plain figure (numbers stay neutral): every row of the list is an open incident, so a row's
 * count carries no alarm icon; `≥ n` where the read stopped, marked by its part for a surface's
 * tests.
 */
export function Figure({
  count,
  atLeast,
  part,
}: {
  readonly count: number
  readonly atLeast?: boolean | undefined
  readonly part: string
}) {
  return (
    <span data-part={part} data-at-least={atLeast === true || undefined}>
      <CountFigure>{countText(count, atLeast)}</CountFigure>
    </span>
  )
}

/** A count the engine did not give: the kit's dash, never 0, why in its title and for a reader. */
export function Uncounted({ why, part }: { readonly why: string; readonly part: string }) {
  return (
    <span title={why} className="text-muted-foreground" data-part={part} data-state="unknown">
      <span aria-hidden="true">{formatCount(null)}</span>
      <span className="sr-only">{why}</span>
    </span>
  )
}

/** A message as far as it is known: marked `…` where the list may have cut its end. */
export function knownText(text: string, cut: boolean): string {
  return cut ? `${text}…` : text
}

/**
 * A message on one line, cut where its cell ends, the whole text the list holds in its title,
 * marked `…` where the list may have cut it (`cut`).
 */
export function Message({
  text,
  cut = false,
  part,
}: {
  readonly text: string
  readonly cut?: boolean
  readonly part: string
}) {
  const known = knownText(text, cut)
  return (
    <span
      className="inline-block max-w-[48ch] truncate align-bottom"
      title={known}
      data-part={part}
      data-state={cut ? "cut" : undefined}
    >
      {known}
    </span>
  )
}

/** Each cluster that lists no process to Pulse: its incidents unknown, never 0. */
export function UnknownEngines({
  causes,
  t,
}: {
  readonly causes: CauseListsData
  readonly t: CausesWords
}) {
  return causes.engines
    .filter(({ unread }) => unread?.includes("noProcessListed") === true)
    .map(({ engine }) => (
      <p key={engine} data-part="causes-unknown">
        {t("list.noProcessListed", { engine })}
      </p>
    ))
}

/**
 * The engines whose answer is still out, in a quiet line: their rows and counts join when it
 * comes; nothing while none is out.
 */
export function StillReading({
  reading,
  t,
}: {
  readonly reading: readonly string[]
  readonly t: CausesWords
}) {
  return reading.length === 0 ? null : (
    <p className="text-muted-foreground" data-part="causes-reading">
      {t("list.reading", { engines: reading.join(", ") })}
    </p>
  )
}
