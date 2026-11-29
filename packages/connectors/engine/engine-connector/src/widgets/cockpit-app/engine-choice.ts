import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type RefCallback,
} from "react"
import { useResetOnChange } from "@miragon/pulse-ui"

/** What the engine switch's select takes: the engine it shows and its handlers. */
export interface EngineChoice {
  /** The engine the select shows: the one a key moved to, else the open one. */
  readonly value: string
  /** The select itself, whose key's character (`keypress`) counts as the key's too. */
  ref: RefCallback<HTMLSelectElement>
  onKeyDown: (event: KeyboardEvent<HTMLSelectElement>) => void
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void
  onBlur: () => void
}

/**
 * The engine switch's commit (F109, #696). A switch is a navigation: the new view takes focus on
 * its heading, which names the engine, so the select may not switch while a reader only looks
 * through the engines. A closed select changes its value on a key (an arrow, Home, End, a letter in
 * Chromium and Firefox on Windows and Linux), in the task of the key's keydown, or for a letter in
 * the task of its character (`keypress`, where Chromium looks the letter up), which the OS can
 * send apart from its keydown: that change only shows the engine, and Enter switches to it. A
 * pick from the open list (a pointer, the list's own Enter, a phone's picker) arrives in a task of
 * its own and switches at once. Leaving the select or Escape shows the open engine again, so the
 * select never names an engine the view does not show.
 */
export function useEngineChoice(engineId: string, onSwitch: (id: string) => void): EngineChoice {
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
  useResetOnChange(engineId, () => setShown(null))
  const commit = (id: string) => {
    setShown(null)
    if (id !== engineId) onSwitch(id)
  }
  return {
    value: shown ?? engineId,
    ref,
    onKeyDown: (event) => {
      if (event.key === "Enter" && shown !== null) {
        event.preventDefault()
        commit(shown)
        return
      }
      if (event.key === "Escape") {
        setShown(null)
        return
      }
      markKeyed()
    },
    onChange: (event) => {
      const id = event.target.value
      if (keyed.current) setShown(id === engineId ? null : id)
      else commit(id)
    },
    onBlur: () => setShown(null),
  }
}
