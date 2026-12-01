// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  envExampleTexts,
  goldenScope,
  goldenTexts,
  markdownTexts,
  scopeFindings,
  sourceTexts,
  trackedTexts,
} from "./camunda8-scope.mjs"

/**
 * The hand-written sentences that state the Camunda 8 scope say what a server of Camunda 8 engines
 * alone lists (#694, F76). Since the chat's cockpit shows a cluster's overview and incidents (#767
 * C2), its process (C4), its instances (C3), an instance and its history (C5), a cause and an
 * incident at its instance (C7), one that keeps a cluster on boards, or says the cockpit shows it
 * no view, holds only of the views it names that the cockpit does not show a cluster in (its
 * jobs), never of the whole
 * cluster or of a view the cockpit shows it in; one that says it beyond the chat's cockpit fails once a tool the model sees reads a cluster,
 * and one that says the chat reads it as JSON fails once no tool does. The scope is the tools/list
 * goldens', which the boot writes from every mark (golden:update), so a mark that widens fails the
 * goldens first and then every sentence here it makes untrue.
 */

const SCOPE = goldenScope()

/** The cockpit as it first read a cluster (#767 C2): its overview and incidents, a board, the landing. */
const FIRST = { ...SCOPE, views: ["overview", "incidents", "board", "landing"] }

/** A cockpit that shows a cluster's jobs too: every view of one engine. */
const WIDER = {
  ...SCOPE,
  views: [...new Set([...SCOPE.views, "cluster-detail", "incident-detail", "jobs"])],
}

/** What a finding names of the views the golden scope's cockpit shows a cluster in. */
const SHOWN = `the cockpit shows it in ${SCOPE.views.join(", ")}`

/** The cockpit before it read a cluster (#767 C1): the board and the landing alone. */
const BEFORE = { ...SCOPE, views: ["board", "landing"] }

/** A server whose model reads a cluster through no tool besides the cockpit. */
const NARROWER = { ...SCOPE, tools: ["engine_list_engines", "engine_open_cockpit"] }

/** @param {string} text @param {boolean} [ui] */
const texts = (text, ui = false) => [{ at: "x", text, ...(ui ? { ui } : {}) }]

/** @param {string} text @param {import("./camunda8-scope.mjs").Camunda8Scope} scope */
const findings = (text, scope) => scopeFindings(texts(text), scope)

describe("the Camunda 8 scope of the hand-written texts", () => {
  it("reads the scope from the goldens: the cockpit's overview, incidents, a cause, process, instances, an instance, an incident at its instance, its history, board and landing, the JSON tools", () => {
    assert.deepEqual([...SCOPE.views].sort(), [
      "board",
      "cluster-detail",
      "history",
      "incident-detail",
      "incidents",
      "instance-detail",
      "landing",
      "overview",
      "process-detail",
      "process-instances",
    ])
    assert.ok(SCOPE.tools.includes("engine_get_screen") && SCOPE.tools.includes("engine_get_board"))
    assert.ok(SCOPE.tools.includes("engine_status"))
  })

  it("finds no sentence of the docs, the env examples, the module or the goldens that the marks no longer bear out", () => {
    const all = [...trackedTexts(), ...goldenTexts()]
    assert.ok(all.length > 10000, `${all.length} texts`)
    // The scanner is not blind: the sentences a wider cockpit and a narrower chat make untrue (since
    // the cockpit shows a cluster's instance list too, C3, those of what stays its one state: the
    // engine module's CONTRIBUTING.md on the cockpit's jobs, which refuse the cluster).
    assert.ok(scopeFindings(all, WIDER).length >= 1, "what stays its one state")
    assert.ok(scopeFindings(all, NARROWER).length >= 8, "the chat's JSON sentences")
    assert.deepEqual(scopeFindings(all, SCOPE), [])
  })

  it("fails on a sentence that keeps a whole cluster on boards, in the cockpit or beyond it", () => {
    const docs = markdownTexts("d.md", "The server reads a Camunda 8\ncluster on boards only.\n")
    assert.deepEqual(scopeFindings(docs, SCOPE), [
      `d.md:1: "The server reads a Camunda 8 cluster on boards only." (${SHOWN})`,
    ])
    // Before the cockpit read a cluster, the tools that read it beyond the cockpit's said so.
    assert.deepEqual(scopeFindings(docs, BEFORE), [
      'd.md:1: "The server reads a Camunda 8 cluster on boards only." (engine_activity_counts, ' +
        "engine_get_board, engine_get_process_definition_xml, engine_get_screen, " +
        "engine_process_stats and engine_status read it too: name the chat's cockpit, or say so)",
    ])
    // One tool alone is named as it is.
    const alone = { ...BEFORE, tools: ["engine_list_engines", "engine_get_board"] }
    assert.match(scopeFindings(docs, alone)[0] ?? "", /\(engine_get_board read it too: /)
    const cell = markdownTexts("t.md", "| Camunda 8 | A cluster's REST API, read for boards. |\n")
    assert.equal(scopeFindings(cell, SCOPE).length, 1)
    const env = envExampleTexts(
      ".env.example",
      "# A Camunda 8 cluster is a profile,\n# read on boards only.\nX=1\n",
    )
    assert.equal(scopeFindings(env, SCOPE).length, 1)
    // The cockpit's model context said so of the server, though it named the cockpit too.
    const context =
      "The operator opened an engine in the engine cockpit that the server reads on boards only " +
      "(it speaks another engine API than the cockpit's views read)."
    assert.equal(findings(context, SCOPE).length, 1)
  })

  // The reviewer's plants: a sentence appended to engine_open_cockpit's description and to the
  // instructions' board rule, each a `+` chain of literals.
  it("reads a TypeScript text whole, over its `+` chain", () => {
    const source = [
      'const ROUTES = "Opens the cockpit. " + "A Camunda 8 engine shows on boards only."',
      'const BOARD_RULE = `- Boards: ${list} lists them. ` + "A Camunda 8 engine shows on " +',
      '  "boards only, no other tool reads it."',
    ].join("\n")
    assert.deepEqual(
      scopeFindings(sourceTexts("s.ts", source), SCOPE).map((finding) => finding.split(":")[1]),
      ["1", "2"],
    )
  })

  it("holds a sentence of the chat's cockpit, and a view's own word, to the views it names", () => {
    const whole = texts("The chat's cockpit shows a Camunda 8 engine on boards only.")
    const word = sourceTexts(
      "de.ts",
      '"Pulse zeigt sie hier nur auf Boards, und kein Board nennt sie."',
      true,
    )
    for (const held of [whole, word]) {
      assert.deepEqual(scopeFindings(held, BEFORE), [])
      assert.ok((scopeFindings(held, SCOPE)[0] ?? "").endsWith(`(${SHOWN})`))
    }
    // What stays on boards, by its views: borne while the cockpit shows a cluster none of them.
    const rest =
      "The chat's cockpit shows a Camunda 8 engine's process and instances on boards only."
    assert.deepEqual(findings(rest, FIRST), [])
    assert.match(
      findings(rest, SCOPE)[0] ?? "",
      /the cockpit shows it in process-detail, process-instances\)$/,
    )
    // What stays its one state since the cockpit shows a cluster's instances (#767 C3), a cause
    // and an incident at its instance (C7): its jobs.
    const left = "The chat's cockpit shows a Camunda 8 engine's jobs on boards only."
    assert.deepEqual(findings(left, SCOPE), [])
    assert.match(findings(left, WIDER)[0] ?? "", /the cockpit shows it in jobs\)$/)
    const incident =
      "The chat's cockpit shows a Camunda 8 engine's jobs and an incident on boards only."
    assert.match(findings(incident, SCOPE)[0] ?? "", /the cockpit shows it in incident-detail\)$/)
    assert.match(
      findings(
        "The chat's cockpit shows a Camunda 8 engine's overview on boards only.",
        SCOPE,
      )[0] ?? "",
      /the cockpit shows it in overview\)$/,
    )
    // Its processes (the plural) are the overview's table, its process (the singular) a view.
    for (const plural of [
      "In the chat's cockpit a Camunda 8 cluster shows its processes on boards only.",
      "Im Chat zeigt das Cockpit die Prozesse eines Camunda-8-Clusters nur auf Boards.",
    ]) {
      assert.match(findings(plural, SCOPE)[0] ?? "", /the cockpit shows it in overview\)$/, plural)
    }
    const singular = "In the chat's cockpit a Camunda 8 cluster's process stays on boards only."
    assert.deepEqual(findings(singular, FIRST), [])
    assert.match(findings(singular, SCOPE)[0] ?? "", /the cockpit shows it in process-detail\)$/)
    // Its instances (the plural) are the instance list (C3), its instance (the singular) a view (C5).
    const instance = "In the chat's cockpit a Camunda 8 cluster's instance stays on boards only."
    assert.deepEqual(findings(instance, FIRST), [])
    assert.match(findings(instance, SCOPE)[0] ?? "", /the cockpit shows it in instance-detail\)$/)
    const instances = "In the chat's cockpit a Camunda 8 cluster's instances stay on boards only."
    assert.deepEqual(findings(instances, FIRST), [])
    assert.match(
      findings(instances, SCOPE)[0] ?? "",
      /the cockpit shows it in process-instances\)$/,
    )
  })

  it("holds a sentence that the chat's cockpit shows a cluster no view to the views it names", () => {
    const tabs = "In the chat's cockpit a Camunda 8 cluster has no Overview, Incidents or Jobs tab."
    assert.match(findings(tabs, SCOPE)[0] ?? "", /the cockpit shows it in overview, incidents\)$/)
    const none = "The cockpit in a chat opens no view of a Camunda 8 engine."
    assert.match(findings(none, SCOPE)[0] ?? "", /the cockpit shows it in overview, incidents, /)
    assert.deepEqual(findings(none, BEFORE), [])
    const tiles = "In the chat a board's tiles of a cluster's process and instances open nothing."
    assert.deepEqual(findings(tiles, FIRST), [])
    assert.equal(findings(tiles, SCOPE).length, 1)
    assert.equal(findings(tiles, WIDER).length, 1)
    // Its jobs stay its one state; an incident opens at its instance since C7.
    const jobs = "In the chat's cockpit a Camunda 8 cluster's jobs open nothing."
    assert.deepEqual(findings(jobs, SCOPE), [])
    assert.match(findings(jobs, WIDER)[0] ?? "", /the cockpit shows it in jobs\)$/)
    const rows = "In the chat's cockpit a Camunda 8 cluster's incident rows open nothing."
    assert.match(findings(rows, SCOPE)[0] ?? "", /the cockpit shows it in incident-detail\)$/)
    // Of the server, not the chat's cockpit: no claim of its views.
    assert.deepEqual(findings("The server refuses a cluster on a Camunda 7 tool.", SCOPE), [])
  })

  it("holds a sentence that the chat reads a cluster as JSON to the tools the model sees", () => {
    const paragraph = texts("A Camunda 8 cluster shows on boards. The model reads it as JSON too.")
    assert.deepEqual(scopeFindings(paragraph, SCOPE), [])
    assert.deepEqual(scopeFindings(paragraph, NARROWER), [
      'x: "The model reads it as JSON too." (no tool the model sees reads it as JSON)',
    ])
  })

  it("leaves a sentence of another dialect, and the only of read-only, alone", () => {
    for (const text of [
      "a dialect the page knows no screen of says it shows on boards only",
      "A Camunda 8 cluster is a profile too, read-only on boards and screens.",
      "The cockpit's facts arrive as JSON.",
    ]) {
      assert.deepEqual(scopeFindings(texts(text), NARROWER), [])
    }
  })
})
