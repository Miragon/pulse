/**
 * An enrichment of an answer built through the engine contract (`data/contract/`): a read whose
 * failure leaves its part `null` ("—"), never a 0, and marks the answer as missing a part, on
 * `missed` and on the record of the floor's build under way (`BuildRecord`), so a floor keeps it for
 * no one and the next call reads the part again (invariant 7). The caller's own cancellation fails
 * the call instead of reading as a missing part.
 */

import { BuildRecord } from "../../lib/engine/build-record.js"
import { cancellationOf } from "../../lib/engine/runtime-errors.js"

/** Whether an enrichment's read failed: an answer that misses one is kept for no one. */
export interface Missed {
  part: boolean
}

/** An enrichment's read: null where it failed, never a 0; the caller's cancellation fails the call. */
export async function enrichment<T>(read: Promise<T>, missed: Missed): Promise<T | null> {
  BuildRecord.current()?.waitsOn(read)
  try {
    return await read
  } catch (error: unknown) {
    if (cancellationOf(error) !== undefined) throw error
    missed.part = true
    return null
  }
}
