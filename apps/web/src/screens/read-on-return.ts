import { useEffect, useEffectEvent } from "react"
import { isPermanentError } from "@miragon/pulse-widget-shell/widgets"

/** How old a screen's last read is before the reader's return reads it again (D10's point 8). */
export const READ_AGAIN_AFTER_MS = 60_000

/** What the reader's return needs of a screen's read: TanStack's query result. */
interface ScreenRead {
  readonly dataUpdatedAt: number
  readonly errorUpdatedAt: number
  readonly error: Error | null
  readonly refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>
}

/**
 * Whether the reader's return at `now` reads `read` again: it settled once (answered or failed;
 * one still in its first read reads already), its own last read is older than 60 s, and its failure
 * is no refusal no retry changes (`permanent`).
 */
function readsAgainAt(
  read: ScreenRead,
  now: number,
  permanent: (error: unknown) => boolean = isPermanentError,
): boolean {
  const last = Math.max(read.dataUpdatedAt, read.errorUpdatedAt)
  if (last === 0 || now - last < READ_AGAIN_AFTER_MS) return false
  return read.error === null || !permanent(read.error)
}

/**
 * Reads a screen's reads again when the reader comes back to the page, its window focused again
 * or its tab shown again, each read by its own last read (`readsAgainAt`), never all of them on one
 * that is old, still reading or refused for good; nothing polls. TanStack's own refetch on focus
 * follows the tab's visibility alone, so a move between two windows would read nothing: the screen
 * listens to both. The two events of one return read once (a read that runs is joined, never
 * started again). Only while `enabled`: a screen that does not read yet reads nothing on a return
 * either.
 */
export function useReadsOnReturn(
  reads: readonly ScreenRead[],
  enabled: boolean,
  permanent: (error: unknown) => boolean = isPermanentError,
): void {
  const onReturn = useEffectEvent(() => {
    const now = Date.now()
    for (const read of reads) {
      if (readsAgainAt(read, now, permanent)) void read.refetch({ cancelRefetch: false })
    }
  })
  useEffect(() => {
    if (!enabled) return undefined
    const onFocus = () => {
      onReturn()
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") onReturn()
    }
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [enabled])
}

/** `useReadsOnReturn` for a screen of one read, or a refusal of its own (`permanent`). */
export function useReadOnReturn(
  read: ScreenRead,
  enabled: boolean,
  permanent: (error: unknown) => boolean = isPermanentError,
): void {
  useReadsOnReturn([read], enabled, permanent)
}
