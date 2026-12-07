/**
 * The API dialects each command serves, and the one rule that refuses a run whose engine speaks
 * another. Every command that runs carries its mark, given where it is created (`subcommand`,
 * command.ts), as every tool of the MCP server names its dialects; a group runs nothing and
 * carries none. The rule is the program's preAction hook (program.ts): commander has parsed the
 * command line, and the action has not started, so a refused command reads no stdin, opens no
 * session and sends nothing.
 */

import type { Command } from "commander"
import { type Dialect, ENV } from "../config/types.js"
import type { EngineAdapter } from "../engine-port/engine-adapter.js"
import { PulseCliError } from "../errors.js"

/** The API an engine of each dialect speaks, as a refusal names it. */
const DIALECT_APIS: Readonly<Record<Dialect, string>> = {
  c7: "the Camunda 7 REST API (Camunda 7, CIB seven, Operaton)",
  c8: "Camunda 8's Orchestration Cluster REST API",
}

const MARKS = new WeakMap<Command, readonly Dialect[]>()

/** Marks `command` as serving the engines of `dialects`, and returns it. */
export function markDialects(command: Command, dialects: readonly Dialect[]): Command {
  MARKS.set(command, dialects)
  return command
}

/** The dialects `command` serves: undefined for a command without a mark, such as a group. */
export function dialectsOf(command: Command): readonly Dialect[] | undefined {
  return MARKS.get(command)
}

/** The command line of `command` from the program on, e.g. `pulse process-instance list`. */
function commandLine(command: Command): string {
  const names: string[] = []
  for (let current: Command | null = command; current !== null; current = current.parent) {
    names.unshift(current.name())
  }
  return names.join(" ")
}

/**
 * The adapter of a run as the one of `dialect`, for a command whose mark names that dialect alone:
 * the program refused any other engine before the action, so one that arrives is a bug of pulse.
 */
export function servedBy<D extends Dialect>(
  engine: EngineAdapter,
  dialect: D,
): Extract<EngineAdapter, { readonly dialect: D }> {
  if (engine.dialect === dialect) return engine as Extract<EngineAdapter, { readonly dialect: D }>
  throw new Error(
    `An engine of ${DIALECT_APIS[engine.dialect]} reached a command of ${DIALECT_APIS[dialect]}, so nothing was sent.`,
  )
}

/**
 * Refuses to run `command` when the engine of the run speaks a dialect its mark does not name
 * (DIALECT_NOT_SERVED, exit 3). A command without a mark is a bug of pulse and runs on no engine
 * (an INTERNAL error with its hint).
 */
export function refuseUnserved(command: Command, engine: EngineAdapter): void {
  const served = dialectsOf(command)
  const line = commandLine(command)
  if (served === undefined) throw new Error(`${line} names no API it runs on, so nothing was sent.`)
  if (served.includes(engine.dialect)) return
  const apis = served.map((dialect) => DIALECT_APIS[dialect]).join(" or ")
  throw new PulseCliError(
    "DIALECT_NOT_SERVED",
    `${line} runs on engines of ${apis}, and the engine of this run speaks ${DIALECT_APIS[engine.dialect]}: nothing was sent.`,
    {
      hint: `Choose a profile of an engine it runs on with --profile or ${ENV.profile}, or give that engine's --url and --flavor.`,
    },
  )
}
