/**
 * The input's texts against the entries of the screens (screen-kinds.ts): the text of each id and
 * filter names the screens that take it and those that need it, so a screen that takes one more
 * says so to the model, and one that takes no more stops saying it; and the tool's own text names
 * every screen. What else a text says is its own.
 */

import { describe, expect, it } from "vitest"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "../module.js"
import { getScreenInput, type ScreenKind } from "../schemas/index.js"
import { ENGINE_GET_SCREEN } from "../tool-names.js"
import { type ScreenParam, SCREENS } from "./screen-kinds.js"

const KINDS = Object.keys(SCREENS) as ScreenKind[]
const LISTS = KINDS.filter((kind) => SCREENS[kind].takes.includes("after"))

/** What a text writes for more than one screen, as the screens it means. */
const SPELLED: readonly (readonly [string, readonly ScreenKind[]])[] = [
  ["Lists but causes", LISTS.filter((kind) => kind !== "causes")],
  ["every list", LISTS],
  ["Every list", LISTS],
]

/** The screens `text` names, and which of them it marks as required: each clause's before its colon. */
function namedIn(text: string) {
  const spelled = SPELLED.reduce(
    (said, [words, kinds]) => said.replaceAll(words, kinds.join(", ")),
    text,
  )
  const words = spelled
    .split(/[;.]/)
    .map((clause) => clause.split(":")[0]?.trim() ?? "")
    .filter((clause) => KINDS.some((kind) => clause.split(/[ ,]/)[0] === kind))
    .flatMap((clause) => clause.split(", "))
  const named = KINDS.filter((kind) => words.some((word) => word.split(" ")[0] === kind))
  return { named, required: KINDS.filter((kind) => words.includes(`${kind} (required)`)) }
}

describe("the texts of engine_get_screen's ids and filters", () => {
  const params = Object.keys(getScreenInput.shape).filter((name) => name !== "screen")

  it("are each of an id or a filter a screen takes", () => {
    const taken = new Set<string>(KINDS.flatMap((kind) => SCREENS[kind].takes))
    expect([...taken].sort()).toEqual([...params].sort())
  })

  it.each(params as ScreenParam[])("%s names the screens that take and need it", (param) => {
    const text = getScreenInput.shape[param].description ?? expect.fail("no text")
    expect(namedIn(text), text).toEqual({
      named: KINDS.filter((kind) => SCREENS[kind].takes.includes(param)),
      required: KINDS.filter((kind) => SCREENS[kind].needs.includes(param)),
    })
  })
})

describe("engine_get_screen's own text", () => {
  const recording = recordingModuleServer()
  engineModule.createPlugin(engineModule.configFromEnv({})).register(recording.server)
  const text = recording.tool(ENGINE_GET_SCREEN).config.description ?? ""

  it.each(KINDS)("says what screen %s holds", (kind) => {
    expect(text).toMatch(new RegExp(`\\b${kind} \\(`))
  })
})
