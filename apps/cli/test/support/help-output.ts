/** What a command prints of its own docs, for the snapshot tests of the workflow commands' help. */

import { expect } from "vitest"
import { execute, fakeRuntime } from "./fake-runtime.js"

/** `output` and `help` of the CLI entry point `run`, passed in as to `execute`. */
export function docsOf(run: Parameters<typeof execute>[0]) {
  /** What the CLI prints with `args`, exit code 0. */
  async function output(args: readonly string[]): Promise<string> {
    const result = await execute(run, args, fakeRuntime())
    expect(result.code).toBe(0)
    return result.stdout
  }

  /** The help without the global options, which help-texts.test.ts checks for every command. */
  async function help(name: string): Promise<string> {
    const text = await output([name, "--help"])
    return text.replace(
      /\nGlobal Options:\n[\s\S]*?\n\n/,
      "\nGlobal Options: (see help-texts.test.ts)\n\n",
    )
  }

  return { output, help }
}
