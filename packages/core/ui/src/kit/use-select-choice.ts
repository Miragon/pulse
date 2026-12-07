import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type RefCallback,
} from "react"
import { useResetOnChange } from "./use-reset-on-change.js"

/** What a select whose choice loads or switches something takes: the value it shows, its handlers. */
export interface SelectChoice {
  /** The value the select shows: the one a key moved to, else the current one. */
  readonly value: string
  /** The select itself, whose key's character (`keypress`) counts as the key's too. */
  readonly ref: RefCallback<HTMLSelectElement>
  readonly onKeyDown: (event: KeyboardEvent<HTMLSelectElement>) => void
  readonly onChange: (event: ChangeEvent<HTMLSelectElement>) => void
  readonly onBlur: () => void
}

export interface SelectChoiceOptions {
  /**
   * What leaving the select does with a value a key moved to: `commit` it (a choice that moves no
   * focus, such as a version whose numbers load) or `revert` to the current one (a switch that
   * moves focus, which may not pull it from where the reader went).
   */
  readonly leave: "commit" | "revert"
}

/**
 * A `NativeSelect` that commits a choice, not every value a key passes (WCAG 3.2.2, F109 and #838).
 * A closed select changes its value on a key (an arrow, Home, End, a letter in Chromium and Firefox
 * on Windows and Linux), in the task of the key's keydown, or for a letter in the task of its
 * character (`keypress`, where Chromium looks the letter up), which the OS can send apart from its
 * keydown: that change only shows the value, and Enter commits it. A pick from the open list (a
 * pointer, the list's own Enter or Space, a phone's picker) arrives in a task of its own and
 * commits at once. Escape shows the current value again; leaving the select commits or reverts by
 * `leave`. `onCommit` runs only for a value other than `current`; spread the result on the select.
 */
export function useSelectChoice(
  current: string,
  onCommit: (value: string) => void,
  options: SelectChoiceOptions,
): SelectChoice {
  const [shown, setShown] = useState<string | null>(null)
  // Set while a key's own task runs, its keydown's or its character's: a change in it came from
  // the key, not from a pick.
  const keyed = useRef(false)
  const markKeyed = useCallback(() => {
    keyed.current = true
    setTimeout(() => {
      keyed.current = false
    }, 0)
  }, [])
  // A native listener: React's keypress prop is deprecated, and the character is what counts.
  const ref = useCallback(
    (select: HTMLSelectElement | null) => {
      if (!select) return undefined
      select.addEventListener("keypress", markKeyed)
      return () => select.removeEventListener("keypress", markKeyed)
    },
    [markKeyed],
  )
  useResetOnChange(current, () => setShown(null))
  const commit = (value: string) => {
    setShown(null)
    if (value !== current) onCommit(value)
  }
  return {
    value: shown ?? current,
    ref,
    onKeyDown: (event) => {
      if (event.key === "Enter" && shown !== null) {
        event.preventDefault()
        commit(shown)
      } else if (event.key === "Escape") setShown(null)
      else markKeyed()
    },
    onChange: (event) => {
      const value = event.target.value
      if (keyed.current) setShown(value === current ? null : value)
      else commit(value)
    },
    onBlur: () => {
      if (options.leave === "commit" && shown !== null) commit(shown)
      else setShown(null)
    },
  }
}
