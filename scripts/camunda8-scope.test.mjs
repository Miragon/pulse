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
 * incident at its instance (C7) and its jobs (#841 J4), one that keeps a cluster on boards, or says
 * the cockpit shows it no view, holds only of the views it names that the cockpit does not show a
 * cluster in (none since J4), never of the whole cluster or of a view the cockpit shows it in; one
 * that says it beyond
 * the chat's cockpit fails once a tool the model sees reads a cluster; one that says the chat reads
 * it on boards and as JSON names a view, and one that says the chat reads it as JSON fails once no
 * tool does. The scope is the tools/list goldens', which the boot writes from every mark
 * (golden:update), so a mark that widens fails the goldens first and then every sentence here it
 * makes untrue.
 */

const SCOPE = goldenScope()

/** The cockpit as it first read a cluster (#767 C2): its overview and incidents, a board, the landing. */
const FIRST = { ...SCOPE, views: ["overview", "incidents", "board", "landing"] }

/** The cockpit before it read a cluster's jobs (#841 J4): every other view of one engine. */
const BEFORE_JOBS = { ...SCOPE, views: SCOPE.views.filter((view) => view !== "jobs") }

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
  it("reads the scope from the goldens: the cockpit's overview, incidents, a cause, process, instances, an instance, an incident at its instance, its history, its jobs, board and landing, the JSON tools and the ticket draft", () => {
    assert.deepEqual([...SCOPE.views].sort(), [
      "board",
      "cluster-detail",
      "history",
      "incident-detail",
      "incidents",
      "instance-detail",
      "jobs",
      "landing",
      "overview",
      "process-detail",
      "process-instances",
    ])
    assert.ok(SCOPE.tools.includes("engine_get_screen") && SCOPE.tools.includes("engine_get_board"))
    assert.ok(SCOPE.tools.includes("engine_status"))
    // An instance's inspection reads a cluster too (#841 M1), and its variables (M3).
    assert.ok(SCOPE.tools.includes("engine_inspect_process_instance"))
    assert.ok(SCOPE.tools.includes("engine_get_process_instance_variables"))
    // The model drafts a ticket of a cluster's incident too (#841 M4).
    assert.ok(SCOPE.tools.includes("engine_format_incident_issue"))
  })

  it("reads the goldens of a cluster that writes too, its retry's description among them", () => {
    const retry = goldenTexts().filter(({ at }) => at.endsWith(" engine_retry_incident"))
    const files = [...new Set(retry.map(({ at }) => at.split(" ")[0]?.split("/").pop()))].sort()
    assert.deepEqual(files, [
      "tools-c8-writable-admin.json",
      "tools-c8-writable-operations.json",
      "tools-mixed-admin.json",
      "tools-mixed-operations.json",
      "tools-mixed-writable-admin.json",
      "tools-mixed-writable-operations.json",
    ])
  })

  it("finds no sentence of the docs, the env examples, the module or the goldens that the marks no longer bear out", () => {
    const all = [...trackedTexts(), ...goldenTexts()]
    assert.ok(all.length > 10000, `${all.length} texts`)
    // The scanner is not blind: the sentences a narrower chat makes untrue. Since the cockpit shows
    // a cluster in every view of one engine (#841 J4), no wider cockpit is left to plant.
    assert.ok(scopeFindings(all, NARROWER).length >= 7, "the chat's JSON sentences")
    assert.deepEqual(scopeFindings(all, SCOPE), [])
  })

  it("fails on a sentence that keeps a whole cluster on boards, in the cockpit or beyond it", () => {
    const docs = markdownTexts("d.md", "The server reads a Camunda 8\ncluster on boards only.\n")
    assert.deepEqual(scopeFindings(docs, SCOPE), [
      `d.md:1: "The server reads a Camunda 8 cluster on boards only." (${SHOWN})`,
    ])
    // Before the cockpit read a cluster, the tools that read it beyond the cockpit's said so; the
    // inspection of an instance (#841 M1), its variables (M3) and an incident's ticket draft
    // (#841 M4) among them.
    assert.deepEqual(scopeFindings(docs, BEFORE), [
      'd.md:1: "The server reads a Camunda 8 cluster on boards only." (engine_activity_counts, ' +
        "engine_format_incident_issue, engine_get_board, engine_get_process_definition_xml, " +
        "engine_get_process_instance_variables, engine_get_screen, " +
        "engine_inspect_process_instance, engine_process_stats and engine_status read it too: " +
        "name the chat's cockpit, or say so)",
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
    // What stayed its one state until the cockpit read a cluster's jobs (#841 J4): its jobs.
    const left = "The chat's cockpit shows a Camunda 8 engine's jobs on boards only."
    assert.deepEqual(findings(left, BEFORE_JOBS), [])
    assert.match(findings(left, SCOPE)[0] ?? "", /the cockpit shows it in jobs\)$/)
    const incident =
      "The chat's cockpit shows a Camunda 8 engine's jobs and an incident on boards only."
    assert.match(
      findings(incident, BEFORE_JOBS)[0] ?? "",
      /the cockpit shows it in incident-detail\)$/,
    )
    assert.match(
      findings(incident, SCOPE)[0] ?? "",
      /the cockpit shows it in incident-detail, jobs\)$/,
    )
    assert.match(
      findings(
        "The chat's cockpit shows a Camunda 8 engine's overview on boards only.",
        SCOPE,
      )[0] ?? "",
      /the cockpit shows it in overview\)$/,
    )
    // Its processes (the plural) are the overview's table, its process (the singular) a view; the
    // Übersicht is the overview, though `\b` knows no Ü.
    for (const plural of [
      "In the chat's cockpit a Camunda 8 cluster shows its processes on boards only.",
      "Im Chat zeigt das Cockpit die Prozesse eines Camunda-8-Clusters nur auf Boards.",
      "Im Chat zeigt das Cockpit die Übersicht eines Camunda-8-Clusters nur auf Boards.",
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
    assert.match(
      findings(tabs, BEFORE_JOBS)[0] ?? "",
      /the cockpit shows it in overview, incidents\)$/,
    )
    assert.match(
      findings(tabs, SCOPE)[0] ?? "",
      /the cockpit shows it in overview, incidents, jobs\)$/,
    )
    const none = "The cockpit in a chat opens no view of a Camunda 8 engine."
    assert.match(findings(none, SCOPE)[0] ?? "", /the cockpit shows it in overview, incidents, /)
    assert.deepEqual(findings(none, BEFORE), [])
    // öffnet starts where no letter stands before it, though `\b` knows no Ö.
    const german =
      "Im Chat zeigt das Cockpit einen Camunda-8-Cluster nicht und ein Klick öffnet nichts."
    assert.match(findings(german, SCOPE)[0] ?? "", /the cockpit shows it in overview, incidents, /)
    assert.deepEqual(findings(german, BEFORE), [])
    const tiles = "In the chat a board's tiles of a cluster's process and instances open nothing."
    assert.deepEqual(findings(tiles, FIRST), [])
    assert.equal(findings(tiles, SCOPE).length, 1)
    // Its jobs stayed its one state until J4 of #841; an incident opens at its instance since C7.
    const jobs = "In the chat's cockpit a Camunda 8 cluster's jobs open nothing."
    assert.deepEqual(findings(jobs, BEFORE_JOBS), [])
    assert.match(findings(jobs, SCOPE)[0] ?? "", /the cockpit shows it in jobs\)$/)
    const rows = "In the chat's cockpit a Camunda 8 cluster's incident rows open nothing."
    assert.match(findings(rows, SCOPE)[0] ?? "", /the cockpit shows it in incident-detail\)$/)
    // Of the server, not the chat's cockpit: no claim of its views.
    assert.deepEqual(findings("The server refuses a cluster on a Camunda 7 tool.", SCOPE), [])
  })

  // The plants are the sentences #767 left behind in the docs, as they read before this rule: none
  // says "only", so no phrase of BOARDS_ONLY found them.
  it("fails on a sentence that the chat reads a cluster on boards and as JSON, naming no view", () => {
    const docs = markdownTexts(
      "d.md",
      [
        "The server reads Camunda 8 clusters on boards and as JSON screens in the chat and whole in",
        "its web app.",
        "",
        "| [Camunda 8](./camunda8.md) | A Camunda 8 cluster on boards and as JSON in the chat |",
        "",
        "- The extension reads [Camunda 8](./vscode/camunda8.md), the web app too, and the chat",
        "  [on boards and as JSON](./mcp/camunda8.md).",
        "",
        "The MCP server shows Camunda 8 clusters on boards in the chat, where the model reads their",
        "screens as JSON too.",
        "",
      ].join("\n"),
    )
    const found = scopeFindings(docs, SCOPE)
    assert.deepEqual(
      found.map((finding) => finding.split(": ")[0]),
      ["d.md:1", "d.md:4", "d.md:6", "d.md:9"],
    )
    for (const finding of found) assert.ok(finding.endsWith(`(${SHOWN})`), finding)
    // Before the cockpit read a cluster (#767 C1), the chat read it on boards and as JSON alone.
    assert.deepEqual(scopeFindings(docs, BEFORE), [])
    // In German, in an env example's comment, and as a view's own word.
    const german = "Im Chat liest Pulse einen Camunda-8-Cluster auf Boards und als JSON."
    assert.equal(findings(german, SCOPE).length, 1)
    const env = envExampleTexts(
      ".env.example",
      "# A Camunda 8 cluster is a profile, read in the\n# chat on boards and as JSON.\nX=1\n",
    )
    assert.equal(scopeFindings(env, SCOPE).length, 1)
    const word = scopeFindings(texts("Pulse shows it here on boards and as JSON.", true), SCOPE)
    assert.equal(word.length, 1)
  })

  it("holds a sentence on boards and JSON that names a view, the cockpit's or what stays there", () => {
    for (const text of [
      // The cockpit's views beside the boards and the JSON, as docs/mcp/camunda8.md says them.
      "In the chat the cockpit shows a Camunda 8 cluster's overview, incidents and instances, " +
        "and the model reads its screens and boards as JSON.",
      "Im Chat zeigt das Cockpit die Übersicht eines Camunda-8-Clusters, Boards und JSON auch.",
      // What stays on boards, by its view: held whichever it names (its jobs did until #841 J4).
      "In the chat a Camunda 8 cluster's jobs stay on boards and in the model's JSON.",
      // Of a tool, neither the chat nor the cockpit.
      "`engine_get_board` reads a Camunda 8 cluster's boards as JSON.",
      // The sentences that replaced the plants.
      "The MCP server reads Camunda 8 clusters in the chat and in its web app.",
      "The extension reads [Camunda 8](./vscode/camunda8.md), the web app and [the chat](./mcp/camunda8.md) too.",
    ]) {
      assert.deepEqual(findings(text, SCOPE), [], text)
    }
    // The cluster named in its paragraph alone, as the cockpit's model context names it.
    const context = texts(
      "The view does not read this Camunda 8 cluster. Its screens and boards still reach the chat " +
        "as JSON.",
    )
    assert.deepEqual(scopeFindings(context, SCOPE), [])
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
