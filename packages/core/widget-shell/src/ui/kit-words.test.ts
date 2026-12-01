import { describe, expect, it } from "vitest"
import {
  BARE_PAUSE_RULE_EN,
  catalogTextFindings,
  glossaryFindings,
  PRODUCT_GLOSSARY,
} from "@miragon/pulse-ui/testing"
import { ASK_AI_PROMPT_LABELS } from "./ask-ai-prompt.js"
import { ARTIFACT_PAGE_HINTS } from "./claude-artifact/artifact-hints.js"
import { ERROR_KINDS } from "./describe-error.js"
import { ERROR_LABELS, type ErrorLabels, type ErrorSource } from "./error-labels.js"
import { KIT_LABELS } from "./kit-labels.js"
import { NEUTRAL_PAGE_HINTS, PAGE_HINTS } from "./page-hints.js"

// The kit's words: the catalog text and glossary half of the brand gates, next to the catalogs
// it reads. The scans of the kit's code read sources from disk, which the browser-only
// tsconfig.widgets.json does not type: ../brand-gates.test.ts.

/**
 * Every source the words branch on, with a key for the rendered entry: a page's connection by a
 * name of a customer's own, which leads its titles as it is.
 */
const ERROR_SOURCES: ReadonlyArray<[key: string, source: ErrorSource]> = [
  ["engineWithId", { type: "engine", id: "prod" }],
  ["engine", { type: "engine" }],
  ["connector", { type: "connector", name: "Acme CRM" }],
  ["unknown", { type: "unknown" }],
]

/** The gates' sample parameters (every property 1) would only reach the fallback branch, so every branch is rendered here. */
function renderedErrorWords(
  labels: ErrorLabels,
  pageHints: (typeof PAGE_HINTS)[keyof typeof PAGE_HINTS],
): Record<string, string> {
  const status = labels.status({ status: 503 })
  const words: Record<string, string> = { status }
  for (const [key, source] of ERROR_SOURCES) {
    const subject = labels.source({ source })
    words[`source.${key}`] = subject
    for (const kind of ERROR_KINDS) {
      words[`${kind}.title.${key}`] = labels[kind].title({ source: subject, status })
      words[`${kind}.hint.${source.type}`] = labels[kind].hint({ source: source.type })
    }
  }
  // A page's words of what to do, which its host brings in place of a chat's (`page-hints.ts`).
  for (const [kind, hint] of Object.entries(pageHints)) words[`${kind}.pageHint`] = hint
  const title = labels.failed.title({
    source: labels.source({ source: ERROR_SOURCES[0][1] }),
    status,
  })
  words["toast.reason"] = labels.toast.reason({ title, reason: "Cannot resolve incident." })
  words["toast.failedHint"] = labels.toast.failedHint()
  words["toast.mayHaveApplied"] = labels.toast.mayHaveApplied()
  return words
}

const ERROR_WORDS = {
  de: renderedErrorWords(ERROR_LABELS.de, PAGE_HINTS.de),
  en: renderedErrorWords(ERROR_LABELS.en, PAGE_HINTS.en),
}

/** What a Claude artifact shows: the same words with its own hints and claude.ai's place. */
const ARTIFACT_WORDS = {
  de: renderedErrorWords(ERROR_LABELS.de, ARTIFACT_PAGE_HINTS.de),
  en: renderedErrorWords(ERROR_LABELS.en, ARTIFACT_PAGE_HINTS.en),
}

/** What a page outside Pulse shows: the same words with the neutral hints. */
const NEUTRAL_WORDS = {
  de: renderedErrorWords(ERROR_LABELS.de, NEUTRAL_PAGE_HINTS.de),
  en: renderedErrorWords(ERROR_LABELS.en, NEUTRAL_PAGE_HINTS.en),
}

describe("the error words are rendered branch by branch", () => {
  it.each(["de", "en"] as const)("%s: the engine and fallback branches differ", (l) => {
    const words = ERROR_WORDS[l]
    const hints = ["engine", "unknown"].map((s) => words[`unreachable.hint.${s}`])
    expect(new Set(hints).size).toBe(2)
    // A connection's hint is any server's, never an engine's.
    expect(words["unreachable.hint.connector"]).toBe(words["unreachable.hint.unknown"])
    const subjects = ERROR_SOURCES.map(([key]) => words[`source.${key}`])
    expect(new Set(subjects).size).toBe(ERROR_SOURCES.length)
    expect(words["source.engineWithId"]).toContain("prod")
    expect(words["source.connector"]).toBe("Acme CRM")
  })
})

/** brand-lint reads Markdown only, not strings in `.ts`/`.tsx`. */
describe("kit copy follows the voice rules", () => {
  it.each([
    ["kit labels (de)", KIT_LABELS.de, "de"],
    ["kit labels (en)", KIT_LABELS.en, "en"],
    ["hand-off fence (de)", ASK_AI_PROMPT_LABELS.de, "de"],
    ["hand-off fence (en)", ASK_AI_PROMPT_LABELS.en, "en"],
    ["error words (de)", ERROR_WORDS.de, "de"],
    ["error words (en)", ERROR_WORDS.en, "en"],
    ["an artifact's error words (de)", ARTIFACT_WORDS.de, "de"],
    ["an artifact's error words (en)", ARTIFACT_WORDS.en, "en"],
    ["a page outside Pulse's error words (de)", NEUTRAL_WORDS.de, "de"],
    ["a page outside Pulse's error words (en)", NEUTRAL_WORDS.en, "en"],
  ] as const)("%s", (_, catalog, language) => {
    expect(catalogTextFindings(catalog, { language })).toEqual([])
  })
})

/** A page posts to no chat: its words never send the reader to one. */
describe("the frame's words for a page", () => {
  it.each([
    ["de", /Chat/],
    ["en", /chat/i],
  ] as const)("%s: say to reload the page, never to ask in a chat", (language, chat) => {
    const { pageSlowHint, pageViewMissing, slowHint, viewMissing } = KIT_LABELS[language]
    for (const words of [pageSlowHint, pageViewMissing]) expect(words).not.toMatch(chat)
    for (const words of [slowHint, viewMissing]) expect(words).toMatch(chat)
  })

  it.each([
    ["de", "PAGE_HINTS", ERROR_WORDS, /Chat/],
    ["en", "PAGE_HINTS", ERROR_WORDS, /chat/i],
    ["de", "ARTIFACT_PAGE_HINTS", ARTIFACT_WORDS, /Chat/],
    ["en", "ARTIFACT_PAGE_HINTS", ARTIFACT_WORDS, /chat/i],
    ["de", "NEUTRAL_PAGE_HINTS", NEUTRAL_WORDS, /Chat/],
    ["en", "NEUTRAL_PAGE_HINTS", NEUTRAL_WORDS, /chat/i],
  ] as const)(
    "%s: the error words for a page with %s never send the reader to a chat",
    (language, _, catalog, chat) => {
      const words: Readonly<Record<string, string | undefined>> = catalog[language]
      // What a page shows: its host's hint where it brings one, else the kind's one hint.
      for (const kind of ERROR_KINDS) {
        for (const source of ["engine", "connector", "unknown"]) {
          const text = words[`${kind}.pageHint`] ?? words[`${kind}.hint.${source}`]
          expect(text, `${kind} (${source})`).not.toMatch(chat)
        }
      }
      // The chat's own words do, where a chat is the way out: the page brings its own for each.
      const asksChat = Object.entries(words).filter(
        ([key, text]) => key.includes(".hint.") && chat.test(text ?? ""),
      )
      expect(asksChat.length).toBeGreaterThan(0)
      for (const [key] of asksChat) {
        expect(words[`${String(key.split(".")[0])}.pageHint`], key).toBeDefined()
      }
    },
  )
})

describe("kit copy uses the product glossary", () => {
  // The MCP views pause nothing of their own, so any "pause" here means the engine's suspension.
  const rules = {
    de: PRODUCT_GLOSSARY.de,
    en: [...PRODUCT_GLOSSARY.en, BARE_PAUSE_RULE_EN],
  }

  it("holds the profile refusal's words: the kit words it (profileRefused)", () => {
    expect(PRODUCT_GLOSSARY.de.map((rule) => rule.use)).toContain("abgelehnt")
    expect(PRODUCT_GLOSSARY.en.map((rule) => rule.use)).toContain("refused")
  })

  // The kit's labels sit in every module's views (hand-offs, list chrome).
  it.each(["de", "en"] as const)("kit labels (%s)", (language) => {
    expect(glossaryFindings(KIT_LABELS[language], rules[language])).toEqual([])
  })

  it.each(["de", "en"] as const)("error words (%s)", (language) => {
    expect(glossaryFindings(ERROR_WORDS[language], rules[language])).toEqual([])
  })

  it.each(["de", "en"] as const)("an artifact's error words (%s)", (language) => {
    expect(glossaryFindings(ARTIFACT_WORDS[language], rules[language])).toEqual([])
  })

  it.each(["de", "en"] as const)("a page outside Pulse's error words (%s)", (language) => {
    expect(glossaryFindings(NEUTRAL_WORDS[language], rules[language])).toEqual([])
  })
})

/**
 * The kinds of the Pulse server's own codes (`[ENGINE_PROFILE_REFUSED]`, `[ENGINE_READ_ONLY]`,
 * `[ENGINE_DIALECT_NOT_SERVED]`, `[UNKNOWN_BOARD]`, `[BOARD_REFUSED]`, `[ENGINE_NOT_SELECTED]`,
 * `[UNKNOWN_ENGINE]`) and texts (a process key not deployed): only their words may name Pulse,
 * since any other kind is a failure any MCP server's tool may give.
 */
const PULSE_KINDS: ReadonlySet<string> = new Set([
  "profileRefused",
  "readOnly",
  "notServed",
  "unknownBoard",
  "boardRefused",
  "engineNotSelected",
  "unknownEngine",
  "unknownProcess",
])

describe("a Claude artifact's words (ARTIFACT_PAGE_HINTS)", () => {
  it("hold the same keys in English and German", () => {
    expect(Object.keys(ARTIFACT_PAGE_HINTS.de).sort()).toEqual(
      Object.keys(ARTIFACT_PAGE_HINTS.en).sort(),
    )
  })

  it.each(["de", "en"] as const)(
    "%s: name claude.ai's Connectors page, where Claude's artifact docs send a viewer to connect",
    (language) => {
      // https://code.claude.com/docs/en/artifacts, "The page shows no live data for a viewer".
      expect(ARTIFACT_PAGE_HINTS[language].connectionPlace).toMatch(
        /^(at|unter) claude\.ai\/customize\/connectors$/,
      )
    },
  )

  it.each([
    ["de", /\bEngine/],
    ["en", /\bengine/i],
  ] as const)(
    "%s: blame no Pulse server and no engine for a failure any server may give, only for Pulse's own codes",
    (language, engine) => {
      const generic = Object.entries(ARTIFACT_PAGE_HINTS[language]).filter(
        ([kind]) => kind !== "connectionPlace" && !PULSE_KINDS.has(kind),
      )
      expect(generic.map(([kind]) => kind)).toEqual(
        expect.arrayContaining([
          "failed",
          "unknown",
          "invalidArguments",
          "notOnServer",
          "unreachable",
        ]),
      )
      expect(generic.filter(([, hint]) => /Pulse/.test(hint ?? ""))).toEqual([])
      expect(generic.filter(([, hint]) => engine.test(hint ?? ""))).toEqual([])
    },
  )

  it("know the kinds of Pulse's own codes by the kit's names", () => {
    expect(ERROR_KINDS).toEqual(expect.arrayContaining([...PULSE_KINDS]))
  })

  it.each([
    ["de", /^Wer die Seite veröffentlicht hat\b/, /versuch/i],
    ["en", /^Whoever published the page\b/, /\btry\b/i],
  ] as const)(
    "%s: send the reader to whoever published the page for the engine and the process its reads name, never to try again",
    (language, publisher, retry) => {
      for (const kind of ["engineNotSelected", "unknownEngine", "unknownProcess"] as const) {
        const hint = ARTIFACT_PAGE_HINTS[language][kind]
        expect(hint, kind).toMatch(publisher)
        expect(hint, kind).not.toMatch(retry)
      }
    },
  )
})
