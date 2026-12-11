import { describe, expect, it } from "vitest"
import { failureLine } from "./action-feedback.js"
import {
  classifyError,
  describeError,
  isPermanentError,
  PLAN_DECLINED_CODE,
  PLAN_UNANSWERED_CODE,
  PLAN_UNCONFIRMED_CODE,
} from "./describe-error.js"

/**
 * A write's plan that ran nothing (W7 (c) of #842) says so first, in the kit's words: the
 * server's refusal of a plan's token by its code, the person's no or an ask their chat app handed
 * back by the code the write hooks set, and a plan `useToolMutation` met by its own; no text
 * carries any of the hooks' codes.
 */

const REFUSALS = [
  "[PLAN_TOKEN_EXPIRED] planToken expired at 2026-12-10T10:05:00.000Z: a plan holds 5 minutes. Call again without planToken for a new plan.",
  "[PLAN_TOKEN_FORGED] planToken does not carry this server's signature: it was altered, or signed with a key this server does not hold.",
  "[PLAN_TOKEN_OTHER_PLAN] planToken confirms a plan with other arguments: it runs only the plan it came with.",
  '[PLAN_TOKEN_OTHER_ENGINE] planToken confirms a plan for engine "prod", and this call goes to "test".',
  "[PLAN_TOKEN_OTHER_CALLER] planToken was made for another caller.",
  "[PLAN_TOKEN_MALFORMED] planToken is no plan token of this server.",
]

const coded = (code: string) => Object.assign(new Error("nothing was sent"), { code })

describe("a refused plan token", () => {
  it.each(REFUSALS)("is a plan that ran nothing: %s", (text) => {
    expect(classifyError(new Error(text)).kind).toBe("planRefused")
  })

  it("is the server's code alone: an engine's text that quotes it is none", () => {
    const quoted =
      "[500 ProcessEngineException] saw [PLAN_TOKEN_EXPIRED] in a variable (engine prod)"
    expect(classifyError(new Error(quoted)).kind).toBe("failed")
  })

  it.each([
    [
      "en",
      "Nothing was sent because the plan is no longer valid",
      "Start the change again for a new plan. If it fails again, ask whoever runs this server.",
    ],
    [
      "de",
      "Es wurde nichts gesendet, weil der Plan nicht mehr gilt",
      "Starte die Änderung noch mal für einen neuen Plan. Klappt es wieder nicht, frag die Person, die den Server betreibt.",
    ],
  ])("%s: says that nothing was sent and how to get a new plan", (locale, title, hint) => {
    const error = new Error(REFUSALS[0])
    expect(describeError(error, locale)).toEqual({
      kind: "planRefused",
      title,
      hint,
      details: REFUSALS[0],
    })
    expect(failureLine(error, locale)).toBe(`${title}. ${hint}`)
  })
})

describe("a plan the person's chat app asked them to run", () => {
  it.each([
    [PLAN_DECLINED_CODE, "planDeclined"],
    [PLAN_UNANSWERED_CODE, "planUnanswered"],
  ])("is known by the code %s, which no text carries", (code, kind) => {
    expect(classifyError(coded(code)).kind).toBe(kind)
    expect(classifyError(new Error(code)).kind).toBe("unknown")
  })

  it.each([
    [
      PLAN_DECLINED_CODE,
      "en",
      "Nothing was sent because you said no",
      "Start the change again if you want it after all.",
    ],
    [
      PLAN_DECLINED_CODE,
      "de",
      "Es wurde nichts gesendet, weil du Nein gesagt hast",
      "Starte die Änderung noch mal, wenn du sie doch willst.",
    ],
    [
      PLAN_UNANSWERED_CODE,
      "en",
      "Nothing was sent because your chat app didn't ask you",
      "Try again. If it happens again, make the change another way.",
    ],
    [
      PLAN_UNANSWERED_CODE,
      "de",
      "Es wurde nichts gesendet, weil deine Chat-App dich nicht gefragt hat",
      "Versuch es noch mal. Passiert das wieder, nimm die Änderung auf einem anderen Weg vor.",
    ],
  ])("%s in %s: says that nothing was sent and why", (code, locale, title, hint) => {
    expect(describeError(coded(code), locale)).toMatchObject({ title, hint })
  })

  it("stays a write's failure: a read never meets one, so none is a refusal no retry changes", () => {
    for (const error of [coded(PLAN_DECLINED_CODE), new Error(REFUSALS[0])]) {
      expect(isPermanentError(error)).toBe(false)
    }
  })
})

describe("a plan useToolMutation met", () => {
  it("is known by the code useToolMutation sets, which no text carries, and no retry changes it", () => {
    expect(classifyError(coded(PLAN_UNCONFIRMED_CODE)).kind).toBe("planUnconfirmed")
    expect(classifyError(new Error(PLAN_UNCONFIRMED_CODE)).kind).toBe("unknown")
    // The same call answers the same plan again: the view offers no Try again.
    expect(isPermanentError(coded(PLAN_UNCONFIRMED_CODE))).toBe(true)
  })
})
