// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { envExampleTexts, markdownTexts, sourceTexts } from "./camunda8-scope.mjs"
import { scannedTexts, writeFindings, writeLists } from "./camunda8-scope-writes.mjs"

/**
 * The hand-written sentences that say what a Camunda 8 cluster writes name the contract's three
 * writes (#942, point 4): the retry of an incident, the change of a variable and, under admin, the
 * cancel of a root instance on the server and of the contract, the first two in the editors, which
 * cancel nothing on a cluster. #911 replaced 34 stale sentences about what a cluster writes by
 * hand; the plants below are lists of its writes among them, as they read before it, each a
 * finding, the sentences that replaced them, none, and the three this gate found on main after
 * it. A phrase of `WRITE_LISTS` marks a clause as a list of a cluster's writes, its subject
 * says whose, and it and the clauses after it that keep its subject what it names; what a list
 * names and whose writes it lists, case by case, is in camunda8-scope.writes-clauses.test.mjs.
 */

/** Why a list of the server's or the contract's writes holds all three. */
const SERVER =
  "a cluster takes the retry of an incident, the change of a variable and, under admin, the " +
  "cancel of a root instance"

/** Why a list of the editors' writes holds two. */
const EDITORS = "the editors retry a cluster's incident and change its variable, and cancel nothing"

const NO_CHANGE = "names no change of a variable"
const NO_CANCEL = "names no cancel of a root instance"
const NO_CHANGE_NOR_CANCEL = `${NO_CHANGE} and no cancel of a root instance`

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

describe("what the hand-written texts say a Camunda 8 cluster writes", () => {
  it("finds no list the writes do not bear out in the texts the read checks read", () => {
    const all = scannedTexts()
    const lists = writeLists(all)
    assert.ok(lists.length >= 30, `${lists.length} lists`)
    // The scanner is not blind: it reads the lists #942 named, the server's and the editors'.
    /** @param {string} file */
    const whose = (file) =>
      [...new Set(lists.filter(({ at }) => at.startsWith(`${file}:`)).map((list) => list.speaker))]
        .sort()
        .join(", ")
    for (const [file, speaker] of [
      ["AGENTS.md", "server"],
      ["docs/mcp/camunda8.md", "server"],
      ["docs/mcp/operations.md", "server"],
      ["docs/mcp/reference.md", "server"],
      ["docs/mcp/usage.md", "server"],
      ["docs/orca/usage.md", "editors"],
      ["docs/vscode/camunda8.md", "editors"],
      ["docs/vscode/usage.md", "editors"],
      ["README.md", "editors, server"],
    ]) {
      assert.equal(whose(file), speaker, file)
    }
    assert.deepEqual(writeFindings(all), [])
  })

  it("fails on the server's and the contract's sentences #911 replaced, as they read before it", () => {
    for (const [text, file] of [
      [
        "The server can route to several engines: CIB seven, Operaton and Camunda 7 mixed in one fleet,\n" +
          "Camunda 8 clusters beside them, which take no write but the retry of an incident.",
        "docs/mcp/reference.md",
      ],
      [
        "- Works with Operaton, CIB seven and Camunda 7; a Camunda 8 cluster it reads in the chat and\n" +
          'in its web app, and the model retries a cluster\'s incident where its profile says `"readOnly": false`\n' +
          "on a server with OAuth ([Camunda 8](https://miragon.github.io/pulse/mcp/camunda8)).",
        "apps/mcp-server/README.md",
      ],
      [
        "| [`engine-connector/`](packages/connectors/engine/engine-connector) | Tools and widgets for Camunda 7, and for Camunda 8 its reads and a retry |",
        "CONTRIBUTING.md",
      ],
      [
        "A dialect (Camunda 7 REST, and Camunda 8's REST API) is a family of its own whose core or\n" +
          "adapter implements this contract, Camunda 8's its reads and the retry of an incident.",
        "packages/connectors/engine/engine-core/README.md",
      ],
      [
        "- `packages/connectors/c8/`: the Camunda 8 family: `c8-core` (`C8Runtime`, `C8Failures` over a\n" +
          "  transport port, `C8Commands` with the retry of an incident) and the editor hosts' private\n" +
          "  `c8-adapter`, which retries an incident where a profile writes and reads the rest",
        "AGENTS.md",
      ],
      // The C8 adapter answers all three on an editors' page too, though no panel cancels.
      [
        "Pulse for VS Code is the VS Code host of the runtime view, the C7 adapter\n" +
          "(`packages/connectors/c7/c7-adapter`) and the C8 adapter (`packages/connectors/c8/c8-adapter`),\n" +
          'which writes one thing, the retry of an incident where a profile says `"readOnly": false`.',
        "apps/vscode/AGENTS.md",
      ],
      [
        "```mermaid\nflowchart TB\n  c8[c8-adapter: reads, retries]\n```",
        "docs/vscode/architecture.md",
      ],
      [
        "| `c8-adapter` | `EngineAdapter`, `ProcessRuntime` and the retry for Camunda 8, and the Operate web UI ([c8-adapter.md](c8-adapter.md)): its wire on the transport |",
        "apps/vscode/docs/adr/architecture.md",
      ],
    ]) {
      assert.deepEqual(why(text, file), [`${NO_CHANGE_NOR_CANCEL}: ${SERVER}`], text)
    }
    // Where the cockpit took the variable change beside the retry, before the cancel came.
    const cockpit =
      "A cause or an instance hands the chat a plan of its fix only where the retry takes its\n" +
      "incidents; no other write of the cockpit reaches a cluster but the variable change."
    assert.deepEqual(why(cockpit, "docs/mcp/camunda8.md"), [`${NO_CANCEL}: ${SERVER}`])
  })

  it("fails on the sentences #911 left, which this gate found on main", () => {
    // The C8 adapter answers the cancel's port too (#842 S8).
    const ports =
      "The C8 adapter (`packages/connectors/c8/c8-adapter`, [c8-adapter.md](c8-adapter.md)) answers the\n" +
      "contract's reads, through the Orchestration Cluster REST API from 8.9 on, and two write ports:"
    assert.deepEqual(why(ports, "apps/vscode/docs/adr/runtime-contract.md"), [
      `${NO_CANCEL}: ${SERVER}`,
    ])
    // A server of clusters alone lists the variable change and, under admin, the cancel too.
    const alone =
      "A server of Camunda 8 engines alone lists exactly those: the engine list, an instance's\n" +
      "inspection and its variables, the retry and the cockpit's gate of it where a cluster takes\n" +
      "writes, and the feeds of the board."
    assert.deepEqual(why(alone, "packages/connectors/engine/engine-connector/README.md"), [
      `${NO_CHANGE_NOR_CANCEL}: ${SERVER}`,
    ])
    // A sentence names what it lists: the cancel in the next one does not count.
    const apart =
      "The adapter that reads Camunda 8, and, where a profile writes, retries an incident and changes\n" +
      "a variable. It answers the cancel of a root instance too, which no panel offers."
    assert.deepEqual(why(apart, "packages/connectors/c8/c8-adapter/src/README.md"), [
      `${NO_CANCEL}: ${SERVER}`,
    ])
    assert.deepEqual(why(apart.replace("variable. It", "variable; it")), [])
  })

  it("fails on the editors' sentences #911 replaced, as they read before it", () => {
    for (const [text, file] of [
      [
        "It reads Camunda 8 clusters too, from 8.9 on, and retries an incident where a profile allows it.",
        "apps/vscode/README.md",
      ],
      [
        "It works with Operaton, CIB seven and Camunda 7, reads [Camunda 8](../vscode/camunda8.md) from\n" +
          "8.9 on, retrying an incident where a profile allows it, and reads the same engine profiles as\n" +
          "the [Pulse CLI](../cli/index.md).",
        "docs/orca/index.md",
      ],
      // Not an editors' page: its subject says whose writes it lists.
      [
        "- **The engines.** Operaton, CIB seven and Camunda 7 over their REST API (`/engine-rest`); the\n" +
          "  extension and the Orca plugin also read [Camunda 8](./vscode/camunda8.md) from 8.9 on and retry\n" +
          "  its incidents where its profile writes, the web app and [the chat](./mcp/camunda8.md) read it\n" +
          "  too, and the CLI [pings a cluster and reads its status](./cli/engines.md#camunda-8).",
        "docs/overview.md",
      ],
      [
        "The VS Code extension and [Pulse for Orca](apps/orca/README.md) also read Camunda 8 clusters from\n" +
          "8.9 on and retry an incident where a profile allows it\n" +
          "([Camunda 8](https://miragon.github.io/pulse/vscode/camunda8)); the MCP server reads them in the\n" +
          "chat and in its web app.",
        "README.md",
      ],
    ]) {
      assert.deepEqual(why(text, file), [`${NO_CHANGE}: ${EDITORS}`], text)
    }
  })

  it("holds the sentences that replaced them", () => {
    for (const [text, file] of [
      [
        "Camunda 8 clusters beside them, which take the retry of an incident, the change of a variable\n" +
          "and, under `admin`, the cancel of a root instance.",
        "docs/mcp/reference.md",
      ],
      [
        "A Camunda 8 cluster it reads in the chat and in its web app, and where its profile says\n" +
          '`"readOnly": false` on a server with OAuth the chat retries its incidents and changes a\n' +
          "variable, under `admin` cancels a root instance too.",
        "apps/mcp-server/README.md",
      ],
      [
        "| Tools and widgets for Camunda 7, and for Camunda 8 its reads and three writes |",
        "CONTRIBUTING.md",
      ],
      [
        "It reads Camunda 8 clusters too, from 8.9 on, and where a profile allows it retries an incident\n" +
          "and changes a variable.",
        "apps/vscode/README.md",
      ],
      [
        "The VS Code extension and Pulse for Orca also read Camunda 8 clusters from 8.9 on and retry an\n" +
          "incident or change a variable where a profile allows it; the MCP server reads them in the chat\n" +
          "and in its web app, and with OAuth on the server the chat takes those two writes and an\n" +
          "admin's cancel of a root instance.",
        "README.md",
      ],
      [
        "```mermaid\n  c8[c8-adapter: reads, retry, variable change, cancel]\n```",
        "docs/vscode/architecture.md",
      ],
    ]) {
      assert.deepEqual(why(text, file), [], text)
      assert.ok(speakers(text, file).length > 0, `a list: ${text}`)
    }
  })

  it("tells the editors' sentences from the server's: by the subject before the phrase, else after it, else by the page", () => {
    const two = "retries a cluster's incident and changes a variable where a profile allows it."
    assert.deepEqual(why(`The extension ${two}`), [])
    assert.deepEqual(why(`The chat ${two}`), [`${NO_CANCEL}: ${SERVER}`])
    assert.deepEqual(why(`The extension reads it, and on a server with OAuth the chat ${two}`), [
      `${NO_CANCEL}: ${SERVER}`,
    ])
    const after =
      "Where a profile allows it, a cluster's incident is retried and a variable changed by"
    assert.deepEqual(speakers(`${after} the extension.`), ["editors"])
    assert.deepEqual(speakers(`${after} the model.`), ["server"])
    // A clause that names no subject speaks of its page's surface.
    assert.deepEqual(why(`It ${two}`, "docs/vscode/usage.md"), [])
    assert.deepEqual(why(`It ${two}`, "docs/mcp/usage.md"), [`${NO_CANCEL}: ${SERVER}`])
    // The C8 adapter, on an editors' page too, answers the cancel, which no panel offers.
    const adapter = `The C8 adapter ${two.replace(".", "")}`
    assert.deepEqual(why(`${adapter}.`, "docs/vscode/architecture.md"), [`${NO_CANCEL}: ${SERVER}`])
    assert.deepEqual(
      why(
        `${adapter}; its cancel of a root instance no panel offers.`,
        "docs/vscode/architecture.md",
      ),
      [],
    )
  })

  it("fails on an editors' sentence that names a cancel, unless it says no panel offers it", () => {
    const cancels =
      "The extension retries a cluster's incident, changes a variable and cancels a root instance\n" +
      "where a profile allows it."
    assert.deepEqual(why(cancels, "apps/vscode/README.md"), [
      "names a cancel the editors do not offer: say that no panel offers it",
    ])
    const offersNone =
      "The extension retries a cluster's incident and changes a variable where a profile allows it,\n" +
      "and offers no cancel there."
    assert.deepEqual(why(offersNone, "apps/vscode/README.md"), [])
  })

  it("fails on a write a cluster does not take, but not on one it says a cluster does not take", () => {
    const three =
      "A Camunda 8 cluster takes the retry of an incident, the change of a variable and the cancel of\n" +
      'a root instance where its profile says `"readOnly": false`'
    assert.deepEqual(why(`${three}.`), [])
    for (const [plant, name] of [
      [", and the migration of an instance", "a migration"],
      [", and moves a token", "a token's move"],
      [", in bulk too", "a bulk write"],
      [", and suspends an instance", "a suspension"],
    ]) {
      assert.deepEqual(why(`${three}${plant}.`), [`names ${name}, which a cluster does not take`])
    }
    assert.deepEqual(why(`${three}, and neither moves a token nor migrates an instance.`), [])
  })

  it("counts the writes a count stands for, in the clause's sentence", () => {
    assert.deepEqual(why("A Camunda 8 cluster takes three writes where its profile writes."), [])
    assert.deepEqual(why("Under OAuth the chat takes two writes of a cluster."), [
      `${NO_CANCEL}: ${SERVER}`,
    ])
    assert.deepEqual(why("Pulse for VS Code writes two things to a cluster."), [])
    assert.deepEqual(
      why("The C8 adapter writes one thing to a cluster, the retry of an incident."),
      [`${NO_CHANGE_NOR_CANCEL}: ${SERVER}`],
    )
  })

  it("leaves a record of its day alone: a dated clause, a `Last reviewed` line, a dated entry", () => {
    for (const record of [
      "- Last reviewed: 2026-12-12 (a sign-in writes); 2026-12-08 (a Camunda 8 cluster writes one\n" +
        "  thing, the retry of an incident, #842 S4)",
      "- 2026-12-08: the C8 adapter answers the retry port where a profile writes, which reverses the\n" +
        "  decision that it writes nothing on a cluster.",
      'Camunda 8 clusters: the extension retries an incident where its profile says `"readOnly": false`\n' +
        "since 2026-12-08.",
    ]) {
      assert.deepEqual(speakers(record), [], record)
    }
    // Undated, the last one is a list, and misses the variable change.
    const undated =
      'Camunda 8 clusters: the extension retries an incident where its profile says `"readOnly": false`.'
    assert.deepEqual(why(undated), [`${NO_CHANGE}: ${EDITORS}`])
  })

  it("reads no list in a single write's own condition, a count of no writes or a sentence of no cluster", () => {
    for (const text of [
      "| `engine_change_variable` | Where the profile writes: one variable of a running cluster's instance by its key |",
      "Each composition root holds two things: the record of one `EngineAdapter` per dialect (`c8` →\n" +
        "`C8Adapter`) and the model reader.",
      "Pulse for VS Code retries an incident where a profile allows it.",
    ]) {
      assert.deepEqual(speakers(text), [], text)
    }
  })

  it("reads an env example's comments and a module's texts, a `+` chain of them as one", () => {
    const env = envExampleTexts(
      ".env.example",
      "# A Camunda 8 cluster whose profile says readOnly false takes two writes on a server with\n" +
        "# OAuth: the retry of an incident and the change of a variable.\nX=1\n",
    )
    assert.match(writeFindings(env)[0] ?? "", /^\.env\.example:1: .*\(names no cancel of a root/)
    const source = sourceTexts(
      "s.ts",
      'const RULE = "Camunda 8 engines take the retry of an incident " + "where its profile says readOnly false."',
    )
    assert.match(
      writeFindings(source)[0] ?? "",
      /^s\.ts:1: .*\(names no change of a variable and no cancel/,
    )
  })
})
