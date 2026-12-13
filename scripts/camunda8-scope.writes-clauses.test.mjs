// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { markdownTexts } from "./camunda8-scope.mjs"
import { writeFindings, writeLists } from "./camunda8-scope-writes.mjs"

/**
 * What a list of a Camunda 8 cluster's writes names and whose writes it lists (#942, point 4), on
 * the sentences that passed or failed the first cut of the gate wrongly: a list names what its own
 * clause and the clauses after it that keep its subject name, never a write it denies or a word
 * that only starts like a verb of change; a subject that joins the server and the editors takes
 * the server's three, the web app and the CLI none; a write tool's own condition and a sentence of
 * Camunda 7's list nothing. The repo-wide case and the sentences #911 replaced are in
 * camunda8-scope.writes.test.mjs.
 */

/** Why a list of the server's or the contract's writes holds all three. */
const SERVER =
  "a cluster takes the retry of an incident, the change of a variable and, under admin, the " +
  "cancel of a root instance"

/** Why a list of the editors' writes holds two. */
const EDITORS = "the editors retry a cluster's incident and change its variable, and cancel nothing"

/** Why a list of a subject that joins the server and the editors holds the server's three. */
const JOINT =
  "a subject of the server and the editors takes the server's three writes, the cancel the " +
  "server's alone"

const NO_CHANGE = "names no change of a variable"
const NO_CANCEL = "names no cancel of a root instance"
const NO_CHANGE_NOR_CANCEL = `${NO_CHANGE} and no cancel of a root instance`
const EDITORS_CANCEL = "names a cancel the editors do not offer: say that no panel offers it"
const NO_WRITE = "names a write: the web app and the CLI write nothing to a cluster"

/**
 * The reasons of each finding of one Markdown text of `file`, the parentheses that close it.
 * @param {string} text
 * @param {string} [file]
 */
const why = (text, file = "d.md") =>
  writeFindings(markdownTexts(file, text)).map((found) =>
    found.slice(found.lastIndexOf(" (") + 2, -1),
  )

/**
 * Whose writes the lists of one Markdown text of `file` name.
 * @param {string} text
 * @param {string} [file]
 */
const speakers = (text, file = "d.md") =>
  writeLists(markdownTexts(file, text)).map(({ speaker }) => speaker)

describe("what a list of a cluster's writes names, and whose writes it lists", () => {
  it("names what its clause and the clauses after it that keep its subject name, not a clause beside it", () => {
    // The editors' usage pages before the variable change (#905): Camunda 7's writes before the
    // semicolon, the cluster's after it.
    for (const [text, file] of [
      [
        "Retry incidents, change variables and move tokens: on local engines by default, elsewhere only when\n" +
          "`pulse.writes` allows it ([Configuration](./configuration.md#settings)); a\n" +
          "[Camunda 8](./camunda8.md) cluster takes the retry alone.",
        "docs/vscode/usage.md",
      ],
      [
        "Retrying incidents, changing variables, moving tokens, cancelling and migrating instances follow\n" +
          "the rules of Pulse for VS Code ([Configuration](./configuration.md)); a Camunda 8 cluster takes\n" +
          "the retry alone ([Camunda 8](../vscode/camunda8.md)).",
        "docs/orca/usage.md",
      ],
      // The chat's writes after the semicolon are not the editors'.
      [
        "The VS Code extension and Pulse for Orca also read Camunda 8 clusters from 8.9 on and retry an\n" +
          "incident where a profile allows it; with OAuth the chat retries an incident, changes a\n" +
          "variable and, under admin, cancels a root instance.",
        "README.md",
      ],
      // With a comma: what a cluster takes alone names only what follows it, the token's move too.
      [
        "Retry incidents and change variables where `pulse.writes` allows it, but a Camunda 8 cluster\n" +
          "takes the retry alone.",
        "docs/vscode/usage.md",
      ],
      [
        "Retry incidents, change variables and move tokens where `pulse.writes` allows it, while a\n" +
          "Camunda 8 cluster takes the retry alone.",
        "docs/orca/usage.md",
      ],
      // A part of Camunda 7's lends nothing, before the cluster's or after it.
      [
        "The extension retries an incident and changes a variable on Camunda 7, but on a Camunda 8\n" +
          "cluster it retries an incident where a profile allows it.",
        "docs/vscode/camunda8.md",
      ],
    ]) {
      assert.deepEqual(why(text, file), [`${NO_CHANGE}: ${EDITORS}`], text)
    }
    for (const text of [
      "The chat retries a Camunda 8 incident where its profile writes, and on Camunda 7 it also\n" +
        "changes variables and cancels instances.",
      "On Camunda 7 the chat changes variables and cancels instances, and on a Camunda 8 cluster it\n" +
        "retries an incident where its profile writes.",
    ]) {
      assert.deepEqual(
        why(text, "docs/mcp/camunda8.md"),
        [`${NO_CHANGE_NOR_CANCEL}: ${SERVER}`],
        text,
      )
    }
    // A part that names another surface lends nothing either; one that keeps the subject does.
    const chat =
      "On a server with OAuth the chat retries a Camunda 8 incident and changes its variable where\n" +
      "its profile writes, while the extension cancels a root instance."
    assert.deepEqual(why(chat, "docs/mcp/camunda8.md"), [`${NO_CANCEL}: ${SERVER}`])
    const kept = chat.replace("while the extension cancels", "and under admin it cancels")
    assert.deepEqual(why(kept, "docs/mcp/camunda8.md"), [])
    // Today's sentence holds on its own words, split at a full stop as at a semicolon.
    const today =
      "Retry incidents, change variables and move tokens: on local engines by default, elsewhere only\n" +
      "when `pulse.writes` allows it. A Camunda 8 cluster takes the retry and the change of an\n" +
      "instance's own variable."
    assert.deepEqual(why(today, "docs/vscode/usage.md"), [])
    assert.deepEqual(why(today.replace("it. A", "it; a"), "docs/vscode/usage.md"), [])
  })

  it("does not name a write it denies", () => {
    const where = 'where its profile says `"readOnly": false`'
    /** @type {Array<[string, string, string[]]>} */
    const denials = [
      [
        `On a server with OAuth the chat retries a Camunda 8 cluster's incident and changes a variable ${where}, and cancels nothing.`,
        "d.md",
        [`${NO_CANCEL}: ${SERVER}`],
      ],
      [
        `The chat retries a Camunda 8 incident ${where}, but changes no variable and cancels no instance.`,
        "d.md",
        [`${NO_CHANGE_NOR_CANCEL}: ${SERVER}`],
      ],
      [
        "It reads Camunda 8 clusters too, from 8.9 on, and retries an incident where a profile allows\n" +
          "it, but changes no variable.",
        "apps/vscode/README.md",
        [`${NO_CHANGE}: ${EDITORS}`],
      ],
      [
        "It reads Camunda 8 clusters too and retries an incident where a profile allows it; it sets no\nvariable.",
        "apps/vscode/README.md",
        [`${NO_CHANGE}: ${EDITORS}`],
      ],
      // The parity row before the variable change, without its days.
      [
        `| Camunda 8 clusters: the extension retries an incident ${where}, and changes no variable, token, cancellation or migration there, while the chat and the web app write nothing to a cluster |`,
        "docs/vscode/parity.md",
        [`${NO_CHANGE}: ${EDITORS}`],
      ],
      // A denial stops at a colon: the token's move after it is taken.
      [
        "No OAuth, no write: the chat retries a Camunda 8 incident, changes a variable, cancels a root\n" +
          "instance and moves a token where a profile allows it.",
        "d.md",
        ["names a token's move, which a cluster does not take"],
      ],
      // "No panel" says so of the cancel only beside it.
      [
        "The extension, whose diagram no panel hides on a Camunda 8 cluster, retries an incident,\n" +
          "changes a variable and cancels a root instance where a profile allows it.",
        "apps/vscode/README.md",
        [EDITORS_CANCEL],
      ],
    ]
    for (const [text, file, reasons] of denials) {
      assert.deepEqual(why(text, file), reasons, text)
    }
    // A "not" after a copula or an auxiliary at most five words on denies the write before it, as
    // the chat's sentences said before the cancel came, but not past a relative word or a
    // conjunction.
    const two =
      "On a Camunda 8 cluster the chat retries an incident and changes a variable where its"
    for (const after of [
      "profile writes; a cancel is not offered.",
      "profile writes, but the cancel it does not take.",
      "profile writes, but the cancel of a root instance it does not take.",
      "profile writes; cancelling is not supported.",
      "profile writes; the cancel of a root instance is not offered there.",
    ]) {
      const text = `${two}\n${after}`
      assert.deepEqual(why(text, "docs/mcp/camunda8.md"), [`${NO_CANCEL}: ${SERVER}`], text)
    }
    for (const incident of [
      "that is not resolved yet",
      "if it is not resolved",
      "once it is not failing any more",
    ]) {
      const text = `The extension retries an incident ${incident} and changes a variable where a\nprofile allows it, on Camunda 8 too.`
      assert.deepEqual(why(text, "apps/vscode/README.md"), [], text)
    }
    // A denial reaches over "or": the migration is denied with the token's move.
    const none = `A Camunda 8 cluster takes three writes ${where}, and none moves a token or migrates an instance.`
    assert.deepEqual(why(none), [])
    assert.deepEqual(why(none.replace("none moves", "it moves")), [
      "names a token's move, which a cluster does not take; names a migration, which a cluster " +
        "does not take",
    ])
  })

  it("reads the change of a variable after a verb of change, never after a word that only starts like one", () => {
    /** @type {Array<[string, string[]]>} */
    const starts = [
      [
        "The editors read a cluster's variables and retry an incident where a profile allows it, on Camunda 8.",
        [`${NO_CHANGE}: ${EDITORS}`],
      ],
      [
        "The extension retries a Camunda 8 incident where a profile allows it, and the editor's\nvariables view stays read-only.",
        [`${NO_CHANGE}: ${EDITORS}`],
      ],
      [
        "On Camunda 8 the chat retries an incident and cancels a root instance under admin where a\nprofile allows it; its settings hold no variables.",
        [`${NO_CHANGE}: ${SERVER}`],
      ],
    ]
    for (const [text, reasons] of starts) {
      assert.deepEqual(why(text), reasons, text)
    }
    for (const change of [
      "the change of an instance's own variable",
      "sets an instance's variable",
      "a variable's change",
      "edits a variable",
    ]) {
      const text = `The extension retries a Camunda 8 incident and takes ${change} where a profile allows it.`
      assert.deepEqual(why(text), [], text)
    }
  })

  it("holds a subject that joins the server and the editors to the server's three, its cancel to the server", () => {
    const two =
      "retry a Camunda 8 cluster's incidents and change its variables where its profile writes"
    for (const text of [
      `The chat and the extension ${two}.`,
      `The extension and the chat ${two}.`,
      "The server, like Pulse for VS Code, retries a Camunda 8 incident and changes a variable where a\nprofile allows it.",
    ]) {
      assert.deepEqual(speakers(text), ["joint"], text)
      assert.deepEqual(why(text), [`${NO_CANCEL}: ${JOINT}`], text)
    }
    assert.deepEqual(
      why(`The chat and the extension ${two}, and the chat cancels a root instance under admin.`),
      [],
    )
    const cancels =
      "The chat and the extension retry a Camunda 8 cluster's incidents, change its variables and\ncancel a root instance where its profile writes."
    assert.deepEqual(why(cancels), [EDITORS_CANCEL])
  })

  it("holds the web app and the CLI to no write, and reads a surface after a preposition as no subject", () => {
    const three =
      "retries a Camunda 8 incident, changes a variable and cancels a root instance where a profile\nallows it."
    assert.deepEqual(why(`The web app ${three}`), [NO_WRITE])
    assert.deepEqual(why(`The CLI ${three}`), [NO_WRITE])
    assert.deepEqual(
      why("It retries a Camunda 8 incident where a profile allows it.", "docs/cli/engines.md"),
      [NO_WRITE],
    )
    // The chat reads in its web app, and the editors read the profiles of the Pulse CLI.
    const server =
      "A Camunda 8 cluster it reads in the chat and in its web app, and where its profile says\n" +
      '`"readOnly": false` on a server with OAuth the chat retries its incidents and changes a\n' +
      "variable, under `admin` cancels a root instance too."
    assert.deepEqual(speakers(server, "apps/mcp-server/README.md"), ["server"])
    assert.deepEqual(why(server, "apps/mcp-server/README.md"), [])
    const editors =
      "It works with Operaton, CIB seven and Camunda 7, reads Camunda 8 from 8.9 on, retrying an\n" +
      "incident and changing a variable where a profile allows it, and reads the same engine profiles\n" +
      "as the Pulse CLI."
    assert.deepEqual(speakers(editors, "docs/orca/index.md"), ["editors"])
  })

  it("reads no list in a write tool's own condition or in a sentence of Camunda 7's", () => {
    for (const [text, file] of [
      [
        "`engine_retry_incident` retries one of a Camunda 8 cluster's incidents of a job without retries\n" +
          'where its profile says `"readOnly": false` on a server with OAuth.',
        "packages/connectors/engine/engine-connector/README.md",
      ],
      // The retry request's own condition, as docs/mcp/usage.md said it before #911.
      [
        '- Failed jobs clear by a retry. "Retry incident …" retries one by its id on either engine kind:\n' +
          "  a Camunda 8 cluster takes it where its profile allows writes, and only for a job without\n" +
          "  retries.",
        "docs/mcp/usage.md",
      ],
    ]) {
      assert.deepEqual(speakers(text, file), [], text)
    }
    // A write tool's condition that says it is a cluster's only write, or that names a second write
    // tool, is the server's list.
    for (const [text, reasons] of [
      [
        '`engine_retry_incident` is the one write a Camunda 8 cluster takes, where its profile says\n`"readOnly": false`.',
        NO_CHANGE_NOR_CANCEL,
      ],
      [
        "On a Camunda 8 cluster only `engine_retry_incident` writes, where its profile writes.",
        NO_CHANGE_NOR_CANCEL,
      ],
      [
        "Of the write tools, a Camunda 8 cluster takes `engine_retry_incident` alone, where its profile\nwrites.",
        NO_CHANGE_NOR_CANCEL,
      ],
      [
        '`engine_retry_incident` writes to a Camunda 8 cluster where its profile says `"readOnly": false`,\nand `engine_change_variable` too.',
        NO_CANCEL,
      ],
      // The docs' own idiom of a cluster's only write, "no other write".
      [
        "`engine_retry_incident` retries a Camunda 8 cluster's incident where its profile writes, and\nno other write reaches a cluster but the variable change.",
        NO_CANCEL,
      ],
      [
        "`engine_retry_incident` retries one of a Camunda 8 cluster's incidents where its profile says\n" +
          '`"readOnly": false`, and a cluster takes no other write.',
        NO_CHANGE_NOR_CANCEL,
      ],
      [
        "A Camunda 8 cluster takes `engine_retry_incident` and no other write tool, where its profile\nwrites.",
        NO_CHANGE_NOR_CANCEL,
      ],
    ]) {
      assert.deepEqual(why(text, "docs/mcp/reference.md"), [`${reasons}: ${SERVER}`], text)
    }
    const beside =
      "On Camunda 7 the panels retry an incident, change a variable, move a token and migrate\n" +
      "instances where a profile allows it. On Camunda 8 they retry an incident and change a variable\n" +
      "where a profile allows it."
    assert.deepEqual(speakers(beside, "docs/vscode/usage.md"), ["editors"])
    assert.deepEqual(why(beside, "docs/vscode/usage.md"), [])
    const clauses =
      "On Camunda 7 the chat retries, suspends and migrates in bulk where a profile allows it; on a\n" +
      "Camunda 8 cluster it takes three writes."
    assert.deepEqual(speakers(clauses), ["server"])
    assert.deepEqual(why(clauses), [])
  })
})
