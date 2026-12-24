// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { agentBudgetFinding, budgetFinding, contentWords, wordBudget } from "./docs-words.mjs"

/**
 * The words a docs page's budget counts (scripts/docs-words.mjs), with planted pages: a table
 * Prettier pads counts as its tight twin, where the line budget let docs/vscode/parity.md triple
 * in size under it (F77, #697). And the one rule of every budget: its page's words rounded up to
 * the next ten, which binds as a line budget at its limit did.
 */

/** A table of `rows` rows, its cells padded to `width` characters as Prettier aligns them. */
function table(rows, width) {
  const cell = (text) => ` ${text.padEnd(width)} `
  const row = (cells) => `|${cells.map(cell).join("|")}|`
  return [
    row(["Feature", "MCP cockpit", "VS Code"]),
    `|${[0, 1, 2].map(() => ` ${"-".repeat(width)} `).join("|")}|`,
    ...Array.from({ length: rows }, (_, i) => row([`Row ${i}`, "shows it", "shows it too"])),
  ].join("\n")
}

describe("a docs page's words", () => {
  it("count a padded table as its tight twin, whose bytes the padding triples", () => {
    const tight = table(5, 12)
    const padded = table(5, 120)
    assert.equal(contentWords(padded), contentWords(tight))
    assert.ok(padded.length > 3 * tight.length)
    assert.equal(contentWords(tight), 5 + 5 * 7)
  })

  it("count what a table's cells grow by, which costs a line budget nothing", () => {
    const lines = (text) => text.split("\n").length
    const row = (cell) => `| Feature | ${cell} | shows it |`
    const short = [row("the cockpit shows it"), row("so does the webview")].join("\n")
    const long = [row("the cockpit shows it ".repeat(50)), row("so does the webview")].join("\n")
    assert.equal(lines(long), lines(short))
    assert.equal(contentWords(long) - contentWords(short), 49 * 4)
  })

  it("count no table rule, pipe, dash or other mark without a letter or a digit", () => {
    assert.equal(contentWords("| --- | :---: | ---: |\n| - | — | → |\n***\n> -"), 0)
    assert.equal(contentWords("| a | 2 |"), 2)
  })

  it("count a paragraph once, however it wraps", () => {
    const words = Array.from({ length: 60 }, (_, i) => `word${i}`)
    const wrap = (width) =>
      words
        .reduce((lines, word) => {
          const last = lines.at(-1) ?? ""
          if (last && `${last} ${word}`.length > width) return [...lines, word]
          return [...lines.slice(0, -1), last ? `${last} ${word}` : word]
        }, /** @type {string[]} */ ([]))
        .join("\n")
    assert.equal(contentWords(wrap(40)), 60)
    assert.equal(contentWords(wrap(100)), 60)
    assert.equal(contentWords(words.join(" ")), 60)
  })

  it("count words of any script, numbers, code and links as content", () => {
    assert.equal(contentWords("Prozessinstanz läuft, 3 Vorfälle."), 4)
    assert.equal(contentWords("`engine_list_engines` → [docs](../mcp/usage.md#tools)"), 2)
    assert.equal(contentWords("```sh\npnpm test\n```"), 3)
  })
})

describe("a docs page's budget", () => {
  it("is its page's words rounded up to the next ten", () => {
    assert.deepEqual([0, 1, 9, 10, 11, 5500, 5501].map(wordBudget), [0, 10, 10, 10, 20, 5500, 5510])
  })

  it("leaves a page fewer than ten words of room, as a line budget at its limit left no line", () => {
    for (const words of [0, 1, 9, 10, 379, 380, 5501, 5509]) {
      const budget = wordBudget(words)
      assert.equal(budgetFinding("vscode/parity.md", words, budget), undefined)
      const grown = budgetFinding("vscode/parity.md", words + 10, budget)
      assert.equal(
        grown,
        `docs/vscode/parity.md has ${words + 10} words, its budget is ${budget}: condense it, ` +
          `or raise the budget to ${budget + 10} and name the reason in the entry's comment`,
      )
    }
  })

  it("fails a budget above the rule, so a page that shrinks lowers its budget with it", () => {
    assert.equal(
      budgetFinding("vscode/parity.md", 5501, 6060),
      "docs/vscode/parity.md has 5501 words, so its budget is 5510, not 6060: every budget is " +
        "its page's words rounded up to the next ten, and a page that shrinks lowers it",
    )
    assert.match(budgetFinding("mcp/developer.md", 799, 890) ?? "", /its budget is 800, not 890/)
    assert.match(budgetFinding("cli/engines.md", 379, 390) ?? "", /its budget is 380, not 390/)
  })

  it("passes the budget the rule gives, and no other", () => {
    assert.equal(budgetFinding("cli/engines.md", 380, 380), undefined)
    assert.equal(budgetFinding("vscode/parity.md", 5501, 5510), undefined)
    assert.match(budgetFinding("vscode/parity.md", 5501, 5505) ?? "", /is 5510, not 5505/)
  })
})

describe("an agent file's budget", () => {
  it("binds a file above it and asks for a lower one once the file is 10 % below", () => {
    assert.equal(agentBudgetFinding("CLAUDE.md", 3400, 3400), undefined)
    assert.equal(agentBudgetFinding("CLAUDE.md", 3060, 3400), undefined)
    assert.match(
      agentBudgetFinding("CLAUDE.md", 3401, 3400) ?? "",
      /^CLAUDE\.md has 3401 words, its budget is 3400: .+Ratchet-Exception/,
    )
    assert.match(agentBudgetFinding("CLAUDE.md", 3059, 3400) ?? "", /more than 10 % below/)
  })

  it("fails a file without a budget", () => {
    assert.match(agentBudgetFinding("CLAUDE.md", 10, undefined) ?? "", /has no budget for CLAUDE/)
  })
})
