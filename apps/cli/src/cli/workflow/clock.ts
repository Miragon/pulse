/** The clock of a wait over the process's runtime, on both dialects. */

import type { Runtime } from "../../runtime.js"
import type { WaitClock } from "../../workflow/wait.js"

export function clockOf(runtime: Runtime): WaitClock {
  return {
    now: () => runtime.now(),
    sleep: (ms) => runtime.sleep(ms),
    // a human at a terminal sees that pulse waits; pipes stay silent
    ...(runtime.stderr.isTTY
      ? {
          notice: (line: string) => {
            runtime.stderr.write(`${line}\n`)
          },
        }
      : {}),
  }
}
