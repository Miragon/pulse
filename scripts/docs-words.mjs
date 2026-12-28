// @ts-check
/**
 * The measure of a docs page's budget (scripts/docs-refs.test.mjs, DOCS_BUDGETS): its words, a
 * word being a run of non-space characters that holds a letter or a digit (F77, #697). A line
 * budget counted the padding Prettier writes into a table: docs/vscode/parity.md tripled while its
 * lines stayed under their budget, three quarters of it spaces and dashes. Words count the content
 * alone: a table's padding, its rule row and its pipes hold no letter, and how a paragraph wraps
 * changes no word.
 */

/** A token of content: it holds a letter or a digit of any script. */
const CONTENT = /[\p{L}\p{N}]/u

/**
 * The words of a page: its tokens between white space that hold a letter or a digit.
 * @param {string} text
 */
export function contentWords(text) {
  return text.split(/\s+/).filter((token) => CONTENT.test(token)).length
}

/**
 * A page's budget by the one rule of DOCS_BUDGETS: its words rounded up to the next ten, so a page
 * at its budget has fewer than ten words of room, as a page at its line budget had no line.
 * @param {number} words
 */
export function wordBudget(words) {
  return Math.ceil(words / 10) * 10
}

/** The budgets of the agent files every session loads, in words: a ratchet (check-ratchets.mjs). */
export const AGENT_BUDGET = "scripts/agent-budget.json"

/**
 * What is wrong with an agent file's budget, if anything: the file holds more words than its
 * budget, or so few that the budget no longer binds. A raise needs a Ratchet-Exception trailer.
 * @param {string} file
 * @param {number} words
 * @param {number | undefined} budget
 * @returns {string | undefined}
 */
export function agentBudgetFinding(file, words, budget) {
  if (typeof budget !== "number") return `${AGENT_BUDGET} has no budget for ${file}`
  if (words > budget) {
    return (
      `${file} has ${words} words, its budget is ${budget}: move what concerns one package into ` +
      `its AGENTS.md or README, drop what a gate's message says, or raise the budget in ` +
      `${AGENT_BUDGET} in a commit whose Ratchet-Exception: trailer says why`
    )
  }
  if (words < budget * 0.9) {
    return (
      `${file} has ${words} words, more than 10 % below its budget of ${budget}: lower it in ` +
      `${AGENT_BUDGET}, or the file grows back unseen`
    )
  }
  return undefined
}

/**
 * What is wrong with a page's budget, if anything: the page holds more words than its budget, or
 * the budget is not what the rule gives the page's words, such as the room a page that shrank
 * would leave to grow back unseen.
 * @param {string} page its path under docs/
 * @param {number} words
 * @param {number} budget
 * @returns {string | undefined}
 */
export function budgetFinding(page, words, budget) {
  const rule = wordBudget(words)
  if (words > budget) {
    return (
      `docs/${page} has ${words} words, its budget is ${budget}: condense it, or raise the ` +
      `budget to ${rule} and name the reason in the entry's comment`
    )
  }
  if (budget !== rule) {
    return (
      `docs/${page} has ${words} words, so its budget is ${rule}, not ${budget}: every budget ` +
      "is its page's words rounded up to the next ten, and a page that shrinks lowers it"
    )
  }
  return undefined
}
