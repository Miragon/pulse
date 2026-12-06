/** Creates subcommands with the settings every command of the CLI needs. */

import type { Command } from "commander"
import type { Dialect } from "../config/types.js"
import { markDialects } from "./dialects.js"
import { exitHandler } from "./errors.js"

/**
 * Adds a group of commands, which runs none itself and so serves no dialect of its own. It
 * inherits output, help and parsing settings from `parent`, and gets its own exit handler so that
 * errors name the command they belong to.
 */
export function commandGroup(parent: Command, name: string): Command {
  const command = parent.command(name)
  return command.exitOverride(exitHandler(command))
}

/**
 * Adds a command that runs, as a group does, marked with the API dialects whose engines it serves
 * (dialects.ts): on an engine of another, the run is refused before its action.
 */
export function subcommand(parent: Command, name: string, dialects: readonly Dialect[]): Command {
  return markDialects(commandGroup(parent, name), dialects)
}
