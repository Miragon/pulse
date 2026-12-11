/**
 * Shell completion through @bomb.sh/tab, which reads the commander program: `pulse completion
 * <shell>` prints the script of a shell, and the script asks the hidden `pulse complete --
 * <words>` for the candidates. Neither reads an engine, so both run on the engines of every
 * dialect, as `commands` and `guide` do.
 */

import tab from "@bomb.sh/tab/commander"
import type { Command } from "commander"
import { markDialects } from "./dialects.js"
import { exitHandler } from "./errors.js"

/** The command that prints a script, and the hidden one the scripts ask for the candidates. */
const COMPLETION_COMMANDS = ["completion", "complete"] as const

/** Adds the completion commands to `program`, once every other command is registered. */
export function registerCompletion(program: Command): void {
  tab(program, { completionCommandName: "completion" })
  for (const name of COMPLETION_COMMANDS) {
    const command = program.commands.find((candidate) => candidate.name() === name)
    if (command === undefined) throw new Error(`@bomb.sh/tab added no ${name} command`)
    // its own exit handler, as every command of commandGroup's, so a usage error names it
    markDialects(command.exitOverride(exitHandler(command)), ["c7", "c8"])
  }
}
