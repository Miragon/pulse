// @ts-check
/**
 * The score of the operator tasks (#343) as `pnpm lint:ratchets` holds it: an app's
 * `test/operator-tasks/score.json` gives each task a line, "passes" or the failure the task is
 * expected to end in today (apps/mcp-server/test/operator-tasks/score.ts). Against the merge base
 * the score only rises: no task leaves it, a task that passed keeps passing, and a task joins it
 * passing. So a change of the model's tools, a consolidation or a rename, rewrites the tasks'
 * steps instead of dropping or failing them. An expected failure may leave (its fix landed) or
 * change how it fails; one that joins needs a Ratchet-Exception trailer that says why.
 */

/** The score file of an app's operator tasks. */
export const SCORE_FILE = /^apps\/[^/]+\/test\/operator-tasks\/score\.json$/

/**
 * Each task's line by its id, the `$comment` left out; none where the file is gone or holds no
 * object.
 * @param {unknown} json
 * @returns {Map<string, unknown>}
 */
function linesOf(json) {
  if (json === null || typeof json !== "object" || Array.isArray(json)) return new Map()
  return new Map(Object.entries(json).filter(([id]) => !id.startsWith("$")))
}

/**
 * What a change of a score file does that lowers the score: a task that left it, one the base let
 * pass that is now expected to fail, and a new task that comes as an expected failure.
 * @param {string} relPath
 * @param {unknown} oldJson the merge base's score
 * @param {unknown} newJson the new side's, null where the file is gone
 * @returns {string[]}
 */
export function scoreDepartures(relPath, oldJson, newJson) {
  const before = linesOf(oldJson)
  const after = linesOf(newJson)
  const left = [...before.keys()].filter((id) => !after.has(id))
  const failing = [...after].filter(([, line]) => line !== "passes").map(([id]) => id)
  return [
    ...left.map(
      (id) =>
        `${relPath} -> "${id}" left the score. A task stays: rewrite its steps for the tools that replace the old ones, or say why it goes in a Ratchet-Exception trailer.`,
    ),
    ...failing
      .filter((id) => before.get(id) === "passes")
      .map(
        (id) =>
          `${relPath} -> "${id}" passed and is now expected to fail. The score only rises: fix what fails the task, or say why in a Ratchet-Exception trailer.`,
      ),
    ...failing
      .filter((id) => !before.has(id))
      .map(
        (id) =>
          `${relPath} -> "${id}" joins the score as an expected failure. A new task joins passing; one that cannot pass yet joins only under a Ratchet-Exception trailer that says why.`,
      ),
  ]
}
