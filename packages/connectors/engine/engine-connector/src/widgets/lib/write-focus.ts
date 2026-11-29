import { useEffect, useLayoutEffect, useRef, useState } from "react"

/**
 * Where focus goes after a write (F110, #696), one rule for every write `useEngineAction` runs:
 * focus stays where it is while that stays. Where the write takes it away (its control gives way
 * to a done mark, its dialog or form closes, the instance it acted on ends) or a refetch later
 * drops what holds it, focus moves to the nearest place that remains, in this order: the control;
 * its row while the list's keys reach it (a row that opens), or its list item's first control; the
 * row or item in its place, the next, else the one before (a done row opens nothing, a refetch
 * drops it); its list's or tab's own tab stop; the view's heading. After the WAI-ARIA APG: a dialog
 * gives focus back to the element that opened it, else to "another element that provides logical
 * work flow" (Dialog (Modal) Pattern), and an item that leaves a list hands focus to the next (its
 * listbox and grid examples). The outcome is said aloud once, for a success as for a failure: by
 * its toast (`useActionFeedback`), else by the dialog that confirmed the write, else, for a refusal
 * no retry changes, which raises no toast, by its control's error line (`EngineAction.errorSaid`).
 * Whatever else shows it stays on screen only: a done mark is plain text, the task form's note
 * that a delegated task went back and the error line beside a toast or a dialog are no live region
 * (`WriteError`'s `said`), and the place that takes focus says what it is, never the outcome again
 * (`write-focus.outcome.test.tsx`). The watch ends as the reader moves focus or points anywhere.
 */

/** A row of a `ListTable` that opens (pulse-ui's `DataTableRow`), or an item of another list. */
const ITEM = "tr[data-row-target], [data-write-item]"
/** A list's own tab stop (a table's region without rows that open) or a tab's panel. */
const PLACE = '[role="region"][tabindex], [role="tabpanel"]'
const CONTROL =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Where a write's control stood as the write began, so its places are known once it is gone. */
interface WriteTrail {
  readonly control: HTMLElement
  readonly item: HTMLElement | null
  /** The items of the control's list then, in order. */
  readonly items: readonly HTMLElement[]
  /** What held the control, the nearest first: a list's or tab's tab stop among them. */
  readonly ancestors: readonly HTMLElement[]
}

const isItem = (el: Element): el is HTMLElement => el instanceof HTMLElement && el.matches(ITEM)

function ancestorsOf(el: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = []
  for (let up = el.parentElement; up; up = up.parentElement) found.push(up)
  return found
}

/** The trail of the element that holds focus as a write begins; none where focus is on no control. */
function trailOf(active: Element | null): WriteTrail | null {
  if (!(active instanceof HTMLElement) || active === active.ownerDocument.body) return null
  const item = active.closest<HTMLElement>(ITEM)
  const items = item?.parentElement ? Array.from(item.parentElement.children).filter(isItem) : []
  return { control: active, item, items, ancestors: ancestorsOf(active) }
}

/** What in an item takes focus: a row that opens itself, another item its first control. */
function focusTargetOf(item: HTMLElement): HTMLElement | null {
  if (!item.isConnected) return null
  if (item.matches("tr")) return item.hasAttribute("data-row-target") ? item : null
  return item.querySelector<HTMLElement>(CONTROL)
}

/** The item in the place of the trail's own: the next one still there, else the one before. */
function itemInPlace({ item, items }: WriteTrail): HTMLElement | null {
  const at = item ? items.indexOf(item) : -1
  if (at < 0) return null
  const candidates = [...items.slice(at + 1), ...items.slice(0, at).reverse()]
  for (const candidate of candidates) {
    const target = focusTargetOf(candidate)
    if (target) return target
  }
  return null
}

/** The view's heading, focusable from script only and drawn without a ring, as a navigation's. */
function headingOf(doc: Document): HTMLElement | null {
  const heading = doc.querySelector<HTMLElement>("main h1") ?? doc.querySelector<HTMLElement>("h1")
  if (heading && !heading.hasAttribute("tabindex")) {
    heading.tabIndex = -1
    heading.style.outlineStyle = "none"
  }
  return heading
}

/** The nearest place of the trail that remains (the rule above), or none. */
function placeAfterWrite(trail: WriteTrail): HTMLElement | null {
  const { control, item } = trail
  if (control.isConnected && control.matches(CONTROL)) return control
  const own = item ? focusTargetOf(item) : null
  return (
    own ??
    itemInPlace(trail) ??
    trail.ancestors.find((place) => place.isConnected && place.matches(PLACE)) ??
    headingOf(control.ownerDocument)
  )
}

/**
 * Keeps focus on the trail's places from the write's outcome on: whenever focus falls to the body
 * (what held it left the document), it moves to the nearest place that remains. A dialog of the
 * write that is still closing keeps it until it is gone. Returns the stop.
 */
function keepWriteFocus(trail: WriteTrail): () => void {
  const doc = trail.control.ownerDocument
  let holder: Element | null = doc.activeElement
  const settle = () => {
    const active = doc.activeElement
    if (active !== null && active !== doc.body) return
    if (doc.querySelector('[role="alertdialog"]')) return
    const place = placeAfterWrite(trail)
    holder = place
    place?.focus()
  }
  const observer = new MutationObserver(settle)
  const moved = (event: FocusEvent) => {
    if (event.target !== holder && !(event.target as Element).closest?.('[role="alertdialog"]')) {
      stop()
    }
  }
  const stop = () => {
    observer.disconnect()
    doc.removeEventListener("focusin", moved, true)
    doc.removeEventListener("pointerdown", stop, true)
  }
  observer.observe(doc.body, { childList: true, subtree: true })
  doc.addEventListener("focusin", moved, true)
  doc.addEventListener("pointerdown", stop, true)
  settle()
  return stop
}

/**
 * The write focus of one write primitive: `begin` notes the trail of the control that runs a write
 * on `key` (the element in focus), `settled` hands focus on after its outcome rendered, until the
 * write on that key succeeded and the trail is spent.
 */
export function useWriteFocus() {
  const trails = useRef(new Map<string, WriteTrail>())
  const [outcome, setOutcome] = useState<{ key: string; done: boolean } | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    const trail = outcome ? trails.current.get(outcome.key) : undefined
    if (!outcome || !trail) return
    if (outcome.done) trails.current.delete(outcome.key)
    stop.current?.()
    stop.current = keepWriteFocus(trail)
  }, [outcome])
  useEffect(() => () => stop.current?.(), [])
  return {
    begin: (key: string) => {
      const trail = trailOf(document.activeElement)
      if (trail) trails.current.set(key, trail)
      else trails.current.delete(key)
    },
    settled: (key: string, done: boolean) => setOutcome({ key, done }),
  }
}
