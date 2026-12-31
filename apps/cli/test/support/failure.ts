/** The PulseCliError an action throws, for the config tests (src/config/resolve*, edit*). */

import { PulseCliError } from "../../src/errors.js"

export function failure(action: () => unknown): PulseCliError {
  try {
    action()
  } catch (error) {
    if (error instanceof PulseCliError) return error
    throw error
  }
  throw new Error("expected an PulseCliError")
}

/** The CLI's error `promise` rejects with; an Error when it resolves. */
export async function rejected(promise: Promise<unknown>): Promise<PulseCliError> {
  const settled = await promise.then(
    () => undefined,
    (error: unknown) => error,
  )
  if (settled instanceof PulseCliError) return settled
  throw new Error("expected a PulseCliError", { cause: settled })
}
