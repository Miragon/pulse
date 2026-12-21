import { VariableDraft } from "@miragon/pulse-blocks"

/**
 * A date of a variable condition both ways: the condition dialog writes this browser's wall clock
 * (`YYYY-MM-DDTHH:mm`, seconds optional, the blocks' `VariableDraft.DATE_PATTERN`), while the
 * address and the list feed carry the instant it names here, with its offset, so a link shared
 * into another time zone lists the same instances; the reader sees the instant on their own clock.
 * The rule is the blocks' (`VariableDraft.instantOf`, `VariableDraft.wallClockOf`), which the
 * chat's cockpit applies too.
 */

/** The instant a wall clock names in this browser's zone; any other value as it is. */
export function instantOf(value: string): string {
  return VariableDraft.instantOf(value)
}

/** An instant on this browser's wall clock, its seconds only where it has some; any other value as it is. */
export function wallClockOf(value: string): string {
  return VariableDraft.wallClockOf(value)
}
