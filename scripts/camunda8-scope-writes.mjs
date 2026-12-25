// @ts-check
/**
 * What the hand-written texts say a Camunda 8 cluster writes, held to the contract's three writes
 * (#942, point 4): the retry of an incident, the change of a variable and the cancel of a root
 * instance, the cancel under `admin` and on the server alone (#842). #911 replaced 34 stale
 * sentences about what a cluster writes by hand, most of them naming the retry alone after the
 * variable change and the cancel came, and no gate had flagged one. The read checks beside this one
 * (camunda8-scope.mjs) hold what a cluster shows; this one reads the same texts (the tracked
 * Markdown, root AGENTS.md among it, the `.env.example` files, the engine module's texts and the
 * tools/list goldens) for the clauses that list what a cluster writes in a phrase of `WRITE_LISTS`,
 * the idiom of the hand-written docs. The module's model contexts say it in an idiom of their own
 * ("where Pulse retries …, and changes nothing else"), which no phrase here reads; its generated
 * texts (the instructions' Camunda 8 line, the refusal) name the write tools themselves, held by
 * the engine module's camunda8-scope.test.ts.
 *
 * A list names what its own clause (a sentence split at a semicolon) names and what the clauses
 * after it that keep its subject name ("…; it answers the cancel too"); "no other write … but"
 * leans on the clause before it. Within each of those clauses a part joined by ", and", ", but" or
 * ", while" (`PART`) lends its writes only where it keeps the subject and does not speak of
 * Camunda 7 alone, and in a list's own clause a phrase of what a cluster takes alone ("takes the
 * retry alone", "read-only but for", `ALONE`) names only what follows it; the writes a cluster does
 * not take are read from what its own clause names so. A write it denies ("cancels nothing",
 * "changes no variable", "a cancel is not offered") it does not name. It fails where it misses a
 * write its subject takes (`TAKES`), names as taken a write a cluster does not take (`FOREIGN`),
 * or says the editors cancel. The server, its chat and its model, and the contract (engine-core,
 * c8-core, the C8 adapter) take all three; the editors' panels the retry and the variable change,
 * since they cancel in bulk, which a cluster does not take, so no panel calls the adapter's cancel;
 * a subject that joins the server and the editors the server's three, its cancel the server's; the
 * web app and the CLI none. A write tool that is a clause's subject states its own condition and
 * lists nothing, unless the clause says it is a cluster's only write in words `TOOL_ALONE` reads
 * ("one write", "only write", "the one", "alone", "only `engine_…`", "no write", "no other write")
 * or names a second write tool. A dated clause, a `Last reviewed` line and a dated entry record
 * their day and are left alone, and so is a sentence of Camunda 7's in a paragraph that speaks of
 * Camunda 8.
 *
 * It reads words, not grammar, so it leaves what its phrases and parts do not reach: a part joined
 * by a bare comma, by "and" without one or by ", whereas", and a part in parentheses, still lend
 * their writes whoever their subject ("…, changing their variables, reads Camunda 8 …", "… where a
 * profile allows it and the chat changes a variable", "… where its profile writes (on Camunda 7 it
 * also changes variables and cancels instances)"); a denial with an adverb before its "not" ("the
 * cancel is still not offered") or in other words ("the cancel stays with Operate") names the
 * write; and a list in a shape no phrase reads ("where a Camunda 8 cluster's profile allows it", a
 * table cell such as "In the C8 adapter, from 8.9 on, the retry", "a cluster takes none") passes
 * unread.
 */
import { goldenTexts, trackedTexts } from "./camunda8-scope.mjs"

/** @typedef {import("./camunda8-scope.mjs").ScopeText} ScopeText */
/** @typedef {readonly [string, RegExp]} Write a write and the words a clause names it with */
/**
 * @typedef {"server" | "editors" | "joint" | "none"} Speaker whose writes a clause lists: the
 * server's or the contract's, the editors', both as one subject, or those of a surface that writes
 * none to a cluster
 */
/**
 * @typedef {object} WriteList a clause that lists what a cluster writes
 * @property {string} at where its text stands
 * @property {string} clause the clause
 * @property {string} own what the clause names (`namingIn`), from a phrase of what a cluster takes
 * alone on (`ALONE`)
 * @property {string} span what it and the clauses after it that keep its subject name
 * @property {Speaker} speaker whose writes it lists
 */

/**
 * @type {Write} The retry of an incident: "retries an incident", "retrying", "the retry",
 * `engine_retry_incident`, `IncidentRetries`, never a job's retries a clause counts ("without
 * retries", "out of retries", "no retries").
 */
const RETRY = ["retry of an incident", /(?<!without |of |no )[Rr]etr(?:y|ies|ied|ying)(?![a-z])/g]

/**
 * @type {Write} The change of a variable: a verb of change, then at most six words with no comma
 * or conjunction, then "variable" ("changes a variable", "the change of an instance's own
 * variable", "sets an instance's variable"); "a variable's change", `engine_change_variable`,
 * `VariableChanges`. Never the variables a clause reads, nor a word that only starts like a verb
 * ("editors", "settings").
 */
const VARIABLE = [
  "change of a variable",
  /\b(?:chang(?:e|es|ed|ing)|edit(?:s|ed|ing)?|set(?:s|ting)?)\b(?:[\s'’]+(?!(?:and|or|but)\b)\w+){0,6}?[\s'’]+variables?\b|\bvariables?(?:['’]s)?\s+(?:change|edit)|VariableChanges|change_variable/gi,
]

/**
 * @type {Write} The cancel of a root instance: "cancels a root instance", "an admin's cancel",
 * `engine_cancel_process_instance`, `InstanceCancellations`.
 */
const CANCEL = ["cancel of a root instance", /cancel\w*/gi]

/** What each speaker writes to a cluster, and why, as a finding says it. */
const TAKES = {
  server: {
    writes: [RETRY, VARIABLE, CANCEL],
    rule:
      "a cluster takes the retry of an incident, the change of a variable and, under admin, " +
      "the cancel of a root instance",
  },
  editors: {
    writes: [RETRY, VARIABLE],
    rule: "the editors retry a cluster's incident and change its variable, and cancel nothing",
  },
  joint: {
    writes: [RETRY, VARIABLE, CANCEL],
    rule:
      "a subject of the server and the editors takes the server's three writes, the cancel the " +
      "server's alone",
  },
  none: {
    writes: [],
    rule: "the web app and the CLI write nothing to a cluster",
  },
}

/**
 * The phrases that say what a cluster writes; a clause that holds one lists its writes:
 * - the rule a surface writes to a cluster under: "where a profile allows it", "where its profile
 *   writes", "where its profile says `"readOnly": false`" (in a module's text "readOnly false"),
 *   "where a cluster takes writes"; a single write's own condition says "the profile" and lists
 *   nothing ("Where the profile writes: one variable …");
 * - a count of them: "writes three things", "takes three", "those two writes", "two write ports";
 * - what it takes alone: "which take the retry of an incident, …", "takes only the retry", "takes
 *   no write but the retry", "no other write … but", "read-only but for";
 * - its reads or its runtime, then its writes: "its reads and the retry", "reads, retry, variable
 *   change, cancel", "reads, runtime, retry", "`ProcessRuntime`, the retry".
 */
const WRITE_LISTS = [
  /\bwhere (?:a|its) profile (?:allows (?:it|writes)|writes|says `?"?readOnly"?:? false)|\bwhere a cluster takes writes\b/i,
  /\btakes (?:those )?(?:two|three)\b|\b(?:two|three) (?:writes|write ports)\b|\bwrites? (?:one thing|two things|three things)\b/i,
  /\btakes? (?:only |no write but )?the retry\b|\bno other write\b.*\bbut\b|\bread-only but for\b/i,
  /(?:\breads|[Rr]untime`?)(?:,| and) (?:runtime(?:,| and) )?(?:the |a )?retr(?:y|ies)\b/,
]

/** A list that leans on the clause before it for what it names: "no other write … but". */
const LEANS_BACK = /\bno other write\b/i

/**
 * What a cluster takes alone, which names only what follows it: "takes only the retry", "takes the
 * retry alone", "no write but the retry", "read-only but for". What its clause names before it
 * ("Retry incidents and change variables where `pulse.writes` allows it, but a Camunda 8 cluster
 * takes the retry alone") is another engine's.
 */
const ALONE =
  /\btakes? (?:only|no write but) the retry\b|\btakes? the retry\b(?=[^,;]*\balone\b)|\bno write but\b|\bread-only but for\b/i

/**
 * Where a clause joins a part of its own: a comma, then "and", "but" or "while" ("…, and on
 * Camunda 7 it also changes variables"). A part that is not the list's lends it its writes only
 * where it keeps the list's subject (`keepsSubject`) and speaks of Camunda 8 or of no engine.
 */
const PART = /,\s+(?=(?:and|but|while)\b)/gi

/**
 * A count that names the writes itself: three are all of them, two the retry and the change.
 * @type {ReadonlyArray<readonly [RegExp, readonly Write[]]>}
 */
const COUNTED = [
  [/\btakes three\b|\bthree (?:writes|write ports|things)\b/i, [RETRY, VARIABLE, CANCEL]],
  [/\btakes (?:those )?two\b|\btwo (?:writes|write ports|things)\b/i, [RETRY, VARIABLE]],
]

/**
 * The writes a cluster does not take, which a list of its writes names only as such ("none moves
 * a token or migrates"): no bulk operation, no token's move and no migration (W10 of #842), and
 * a cluster suspends nothing.
 * @type {readonly Write[]}
 */
const FOREIGN = [
  ["a token's move", /\bmov(?:e|es|ing) (?:a |the |its )?tokens?\b|\btoken moves?\b/gi],
  ["a migration", /\bmigrat(?:e|es|ing|ion|ions)\b/gi],
  ["a bulk write", /\b(?:bulk|batch)\b/gi],
  ["a suspension", /\bsuspen(?:d|ds|ding|sion)\b/gi],
]

/**
 * A word that denies what follows it within five words, unless a stop or a conjunction that
 * starts another statement comes between: "changes no variable", "neither moves a token nor
 * migrates", never the retry of "takes no write but the retry".
 */
const NEGATION = /\b(?:no|none|not|nothing|never|nor|neither|without|cannot)\b/gi
const NEGATION_BREAK = /[;:.]|\b(?:and|but|while|where|which|though|yet)\b/i
/**
 * A write denied by the words after it: "nothing", "none" or "no" right after it ("cancels
 * nothing", "cancels no instance"), or "is", "are", "does" or "do" with "not" or "n't", "cannot" or
 * "can't" at most five words after it, none of those words "that", "which", "who", "whose",
 * "where", "when", "and", "or", "but", "if", "once", "unless", "since", "because", "until", "while"
 * or "as" ("a cancel is not offered", "the cancel of a root instance it does not take", "cancelling
 * isn't supported"); never the panel of "its cancel no panel offers", nor the incident of "retries
 * an incident that is not …" or "retries an incident if it is not resolved".
 */
const DENIED_AFTER =
  /^\w*\s+(?:nothing|none|no\b(?!\s+panel))|^\w*(?:\s+(?!(?:that|which|who|whose|where|when|and|or|but|if|once|unless|since|because|until|while|as)\b)\w+){0,5}?\s+(?:(?:is|are|does|do)(?:\s+not\b|n['’]t\b)|cannot\b|can['’]t\b)/i

/** The ways a clause of the editors says no panel offers the cancel the C8 adapter answers. */
const NO_PANEL = /\bno panel\b|\boffers? (?:no cancel|nowhere)\b|\bcancel nothing\b/gi

/** The words just before a cancel that make it the server's: the chat's, the server's, the model's. */
const SERVER_CANCEL = /\b(?:chat|server|model)\b(?:\W+\w+){0,2}\W*$/i

/**
 * Who a clause names: the editors (their panels, the extension, the Orca plugin, the runtime
 * view), a surface that writes nothing to a cluster (the web app, the CLI), a write tool, whose
 * own condition a clause it is the subject of states, or the server (its chat, its model, any
 * other tool) and the contract (engine-core, c8-core, the C8 adapter).
 */
const SPEAKERS =
  /\b(?<editors>(?:Pulse for )?(?:VS Code|Orca)|extension|editors?|editor hosts?|panels?|runtime view|webview)\b|\b(?<none>web app|CLI)\b|(?<tool>\bengine_(?:retry_incident|change_variable|cancel_process_instance)\b)|\b(?:server|chat|model|MCP|admin|adapters?|c8-core|C8Commands|engine-core)\b|\bengine_\w+/gi

/**
 * The words that make a write tool's own condition a list of the server's writes, since they say
 * it is a cluster's only write: "one write" or "only write" ("the one write", "the only write"),
 * "the one", "alone" ("`engine_retry_incident` alone"), "only `engine_…`" ("only
 * `engine_retry_incident`"), "no write" and "no other write" ("a cluster takes no other write").
 * Never a bare "only", which a condition says too ("and only for a job without retries").
 */
const TOOL_ALONE =
  /\bno (?:other )?write\b|\b(?:one|only) write\b|\bthe one\b|\balone\b|\bonly\s+[`"]?engine_/i

/** The write tools, two of which in one clause list the server's writes as two joined subjects do. */
const WRITE_TOOLS = /\bengine_(?:retry_incident|change_variable|cancel_process_instance)\b/g

/** What joins two subjects into one: "the chat and the extension", "the server, like Pulse for VS Code". */
const JOINED = /^[\s`]*(?:,\s*)?(?:(?:and|or|like|as well as|together with)\s+)?(?:the\s+)?[\s`]*$/i

/** The pages whose clause that names no subject speaks of the editors, or of a surface that writes none. */
const EDITORS_PAGES =
  /^(?:apps\/(?:vscode|orca)|docs\/(?:vscode|orca)|packages\/core\/runtime-view)\//
const NONE_PAGES = /^(?:apps|docs)\/(?:cli|web)\//

/** A text that speaks of Camunda 8, and one that speaks of Camunda 7's engines. */
const CAMUNDA_8 = /Camunda[ -]8|\bc8\b|camunda8|\bcluster/i
const CAMUNDA_7 = /Camunda[ -]7|CIB seven|Operaton|\bc7\b/i

/** A day a clause records, and a text that records one: a dated entry, a `Last reviewed` line. */
const DATED = /\b20\d\d-\d\d-\d\d\b/
const RECORD = /^(?:[-*+]\s+)?(?:Last reviewed:|20\d\d-\d\d-\d\d\b)/

/** A text with its Markdown links' targets dropped, whose paths would read as subjects. */
const unlinked = (/** @type {string} */ text) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")

/** Whether `text` speaks of Camunda 7's engines and not of Camunda 8. */
const camunda7Only = (/** @type {string} */ text) => CAMUNDA_7.test(text) && !CAMUNDA_8.test(text)

/**
 * @typedef {object} Subject a subject a clause names
 * @property {Speaker | "tool"} kind whose
 * @property {number} start where it starts
 * @property {number} end where it ends
 */

/**
 * A surface that stands in a prepositional phrase, its preposition, an article and at most two
 * names before it ("in its web app", "as the Pulse CLI", "under `admin`"): an object, never the
 * subject of a list. "by" names the agent and stays out, and a second article starts a subject of
 * its own ("with OAuth the chat").
 */
const OBJECT =
  /\b(?:in|on|of|for|to|with|from|through|as|into|than|under|beside|at|via|over)\s+(?:(?:a|an|the|its|their|this|that)\s+)?(?:[A-Z][\w-]*\s+){0,2}[`"(]*$/

/**
 * The subjects `text` names, but the panels of "no panel offers it" and those in a prepositional
 * phrase (`OBJECT`).
 * @param {string} text
 * @returns {Subject[]}
 */
function subjectsIn(text) {
  const masked = text.replace(NO_PANEL, (found) => " ".repeat(found.length))
  return [...masked.matchAll(SPEAKERS)]
    .filter((found) => !OBJECT.test(masked.slice(0, found.index)))
    .map((found) => {
      const { editors, none, tool } = found.groups ?? {}
      /** @type {Subject["kind"]} */
      const kind = editors ? "editors" : none ? "none" : tool ? "tool" : "server"
      return { kind, start: found.index, end: found.index + found[0].length }
    })
}

/**
 * Whose writes subjects joined into one list: the server's and the editors' together are a joint
 * subject, a write tool alone states its own condition.
 * @param {readonly Subject[]} joined
 * @returns {Speaker | "tool"}
 */
function kindOf(joined) {
  const kinds = new Set(joined.map(({ kind }) => kind))
  if (kinds.has("editors")) return kinds.has("server") ? "joint" : "editors"
  if (kinds.has("server")) return "server"
  return joined.length === 1 ? joined[0].kind : "server"
}

/**
 * Whose writes `clause` lists, its list's phrase at `index`: the subject it names last before the
 * phrase with those joined to it ("the chat and the extension"), else the first after it ("is
 * retried by the extension"), else its page's. A clause that says a cluster "takes it", one write
 * named before, states that write's condition.
 * @param {string} clause
 * @param {number} index
 * @param {string} at
 * @returns {Speaker | "tool"}
 */
function speakerOf(clause, index, at) {
  if (/\btakes it\s*$/i.test(clause.slice(0, index))) return "tool"
  const subjects = subjectsIn(clause)
  const before = subjects.filter(({ end }) => end <= index)
  const joined = before.slice(-1)
  for (let i = before.length - 2; i >= 0; i -= 1) {
    if (!JOINED.test(clause.slice(before[i].end, joined[0].start))) break
    joined.unshift(before[i])
  }
  if (joined.length > 0) return kindOf(joined)
  const after = subjects.find(({ start }) => start >= index)
  if (after !== undefined) return after.kind === "tool" ? "server" : after.kind
  if (EDITORS_PAGES.test(at)) return "editors"
  return NONE_PAGES.test(at) ? "none" : "server"
}

/**
 * Whether `clause`, after a list of `speaker`'s writes, keeps its subject: before its first write
 * word it names no other surface and no engine of Camunda 7's.
 * @param {string} clause
 * @param {Speaker} speaker
 */
function keepsSubject(clause, speaker) {
  const first = Math.min(
    ...[RETRY, VARIABLE, CANCEL].map(([, words]) => clause.search(words)).filter((i) => i >= 0),
    clause.length,
  )
  const head = clause.slice(0, first)
  const same = speaker === "joint" ? ["server", "editors"] : [speaker]
  const others = subjectsIn(head).filter(({ kind }) => kind !== "tool" && !same.includes(kind))
  return others.length === 0 && !camunda7Only(head)
}

/**
 * Where in `clause` a phrase of `WRITE_LISTS` stands first, if one does and the clause records no
 * day.
 * @param {string} clause
 */
function listAt(clause) {
  const found = WRITE_LISTS.map((list) => clause.search(list)).filter((index) => index >= 0)
  return found.length === 0 || DATED.test(clause) ? undefined : Math.min(...found)
}

/**
 * Whose writes `clause` lists, its list's phrase at `index`, if any: none where a write tool, or a
 * write named before ("a cluster takes it where …"), is its subject, since it then states that
 * write's own condition, unless it says that write is a cluster's only one (`TOOL_ALONE`) or names
 * a second write tool ("…, and `engine_change_variable` too"), which makes it the server's list.
 * @param {string} clause
 * @param {number} index
 * @param {string} at
 * @returns {Speaker | undefined}
 */
function listerOf(clause, index, at) {
  const speaker = speakerOf(clause, index, at)
  if (speaker !== "tool") return speaker
  const tools = new Set(clause.match(WRITE_TOOLS))
  return TOOL_ALONE.test(clause) || tools.size > 1 ? "server" : undefined
}

/**
 * The parts of `text` that `PART` joins, each with where it starts.
 * @param {string} text
 */
function partsOf(text) {
  /** @type {Array<{ start: number, text: string }>} */
  const parts = []
  let start = 0
  for (const found of text.matchAll(PART)) {
    parts.push({ start, text: text.slice(start, found.index) })
    start = found.index + found[0].length
  }
  return [...parts, { start, text: text.slice(start) }]
}

/**
 * What `clause` names as `speaker`'s writes: the part of it that holds `index` (its list's phrase,
 * or its start), and the parts beside that one that keep the subject and do not speak of Camunda 7
 * alone; none where the part that holds `index` speaks of Camunda 7 alone.
 * @param {string} clause
 * @param {number} index
 * @param {Speaker} speaker
 */
function namingIn(clause, index, speaker) {
  const parts = partsOf(clause)
  const own = parts.filter(({ start }) => start <= index).at(-1)
  if (own === undefined || camunda7Only(own.text)) return undefined
  return parts
    .filter(
      (part) => part === own || (!camunda7Only(part.text) && keepsSubject(part.text, speaker)),
    )
    .map(({ text }) => text)
    .join(", ")
}

/**
 * The span of the list `clauses[at]` of `speaker`, `own` what that clause names: it, the clauses
 * after it that keep its subject, and the clause before it where it leans on that one, each of
 * them by what it names (`namingIn`).
 * @param {readonly string[]} clauses
 * @param {number} at
 * @param {string} own
 * @param {Speaker} speaker
 */
function spanOf(clauses, at, own, speaker) {
  let end = at + 1
  while (end < clauses.length && keepsSubject(clauses[end], speaker)) end += 1
  const back = at > 0 && LEANS_BACK.test(clauses[at]) && keepsSubject(clauses[at - 1], speaker)
  const naming = (/** @type {string} */ clause) => namingIn(clause, 0, speaker) ?? ""
  const before = back ? [naming(clauses[at - 1])] : []
  return [...before, own, ...clauses.slice(at + 1, end).map(naming)].join(" ")
}

/**
 * The clauses of `sentence` (split at a semicolon) that list what a cluster writes, but those of
 * Camunda 7 and those that state one write's own condition. A list's clause names what stands from
 * a phrase of what a cluster takes alone on (`ALONE`), else all of it, by `namingIn`.
 * @param {string} sentence
 * @param {string} at
 * @returns {WriteList[]}
 */
function listsIn(sentence, at) {
  const clauses = sentence.split(/(?<=;)\s+/)
  return clauses.flatMap((clause, index) => {
    const phrase = listAt(clause)
    if (phrase === undefined || camunda7Only(clause)) return []
    const speaker = listerOf(clause, phrase, at)
    if (speaker === undefined) return []
    const from = Math.max(clause.search(ALONE), 0)
    const own = namingIn(clause.slice(from), Math.max(phrase - from, 0), speaker)
    if (own === undefined) return []
    return [{ at, clause, own, span: spanOf(clauses, index, own, speaker), speaker }]
  })
}

/**
 * The clauses of `texts` that list what a cluster writes (`WRITE_LISTS`), each with its span and
 * whose writes it lists, but those that record a day or speak of Camunda 7's engines alone. A
 * text splits into sentences at a full stop, a question or exclamation mark before a space.
 * @param {readonly ScopeText[]} texts
 * @returns {WriteList[]}
 */
export function writeLists(texts) {
  return texts.flatMap(({ at, text }) => {
    const unit = unlinked(text).replace(/\s+/g, " ").trim()
    if (!CAMUNDA_8.test(unit) || RECORD.test(unit)) return []
    return unit
      .split(/(?<=[.!?])\s+/)
      .flatMap((sentence) => (camunda7Only(sentence) ? [] : listsIn(sentence, at)))
  })
}

/**
 * Whether the word of `text` at `index`, `length` long, is denied: by a negation within the five
 * words before it, or inside it ("changes no variable"), or by the word after it.
 * @param {string} text
 * @param {number} index
 * @param {number} length
 */
function denied(text, index, length) {
  const words = text.slice(0, index).split(/\s+/)
  const before = words.slice(-6).join(" ")
  const negation = [...before.matchAll(NEGATION)].at(-1)
  const inBefore =
    negation !== undefined &&
    !NEGATION_BREAK.test(before.slice(negation.index + negation[0].length))
  const found = text.slice(index, index + length)
  return inBefore || /\b(?:no|not)\b/i.test(found) || DENIED_AFTER.test(text.slice(index + length))
}

/**
 * Where `words` names its write in `text` and does not deny it.
 * @param {string} text
 * @param {RegExp} words
 */
const takenIn = (text, words) =>
  [...text.matchAll(words)].filter((found) => !denied(text, found.index, found[0].length))

/**
 * The writes `span` names and does not deny, by their words or by a count.
 * @param {string} span
 * @returns {Set<Write>}
 */
function namedIn(span) {
  const counted = COUNTED.flatMap(([count, writes]) => (count.test(span) ? writes : []))
  const named = [RETRY, VARIABLE, CANCEL].filter(([, words]) => takenIn(span, words).length > 0)
  return new Set([...named, ...counted])
}

/**
 * The writes a cluster does not take that `own`, what a list's clause names, names as taken.
 * @param {string} own
 */
const foreignIn = (own) =>
  FOREIGN.filter(([, words]) => takenIn(own, words).length > 0).map(([name]) => name)

/**
 * Whether `span` names a cancel as the editors': one it does not deny, with no "no panel" in the
 * eight words before it or the fourteen after it, no admin there and no chat, server or model
 * just before it.
 * @param {string} span
 */
function editorsCancelIn(span) {
  return takenIn(span, CANCEL[1]).some((found) => {
    const before = span.slice(0, found.index).split(/\s+/).slice(-9).join(" ")
    const after = span.slice(found.index).split(/\s+/).slice(0, 15).join(" ")
    const near = `${before} ${after}`
    const noPanel = new RegExp(NO_PANEL.source, "i").test(near)
    return !noPanel && !/\badmin\b/i.test(near) && !SERVER_CANCEL.test(before)
  })
}

/**
 * Why `list` does not say what its speaker writes to a cluster, if it does not.
 * @param {WriteList} list
 * @returns {string[]}
 */
function unborne({ own, span, speaker }) {
  const { writes, rule } = TAKES[speaker]
  const named = namedIn(span)
  const missing = writes.filter((write) => !named.has(write)).map(([name]) => name)
  const why = missing.length === 0 ? [] : [`names no ${missing.join(" and no ")}: ${rule}`]
  if (speaker === "none" && named.size > 0) why.push(`names a write: ${rule}`)
  if ((speaker === "editors" || speaker === "joint") && editorsCancelIn(span)) {
    why.push("names a cancel the editors do not offer: say that no panel offers it")
  }
  return [...why, ...foreignIn(own).map((name) => `names ${name}, which a cluster does not take`)]
}

/**
 * Every clause of `texts` that lists what a cluster writes and does not bear it out, as
 * "at: clause (why)".
 * @param {readonly ScopeText[]} texts
 */
export function writeFindings(texts) {
  return writeLists(texts).flatMap((list) => {
    const why = unborne(list)
    return why.length === 0 ? [] : [`${list.at}: "${list.clause}" (${why.join("; ")})`]
  })
}

/** The texts the read checks read: the tracked ones and the tools/list goldens. */
export const scannedTexts = () => [...trackedTexts(), ...goldenTexts()]
