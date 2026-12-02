// @ts-check
/**
 * The cells of a Markdown table as GitHub and npm render them (GFM): a row splits at every pipe
 * not escaped with a backslash, a pipe inside a code span too, and a cell past the header's is
 * dropped without a word. A union written into a cell (`"danger" | "warning"`) cut the README's
 * row of building blocks after it, and the names behind the pipe never rendered.
 */

/** A table's delimiter row: cells of dashes, each with an optional colon on either side. */
const DELIMITER = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/

/** A fence's opening or closing line: three backticks or tildes, indented up to three spaces. */
const FENCE = /^ {0,3}(`{3,}|~{3,})/

/**
 * The cells GFM reads in a table row: one more than its unescaped pipes, leaving out a leading
 * and a trailing pipe.
 * @param {string} line
 */
export function cellCount(line) {
  let row = line.trim()
  if (row.startsWith("|")) row = row.slice(1)
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1)
  let cells = 1
  for (let i = 0; i < row.length; i += 1) {
    if (row[i] === "\\") i += 1
    else if (row[i] === "|") cells += 1
  }
  return cells
}

/**
 * The fence open after `line`: the one it opens, none where it closes the open one.
 * @param {string | undefined} fence
 * @param {string} line
 */
function fenceAfter(fence, line) {
  const marker = FENCE.exec(line)?.[1]
  if (marker === undefined) return fence
  if (fence === undefined) return marker
  return marker[0] === fence[0] && marker.length >= fence.length ? undefined : fence
}

/**
 * Whether `line` is a table's delimiter row under the header `previous`.
 * @param {string} line
 * @param {string} previous
 */
const isDelimiter = (line, previous) =>
  DELIMITER.test(line.trim()) && line.includes("-") && previous.includes("|")

/**
 * Every body row of a table in `lines` outside fenced code: its line's index, its cells and its
 * header's. A table ends at its first line without a pipe.
 * @param {string[]} lines
 * @returns {{ index: number; cells: number; header: number }[]}
 */
function tableRows(lines) {
  /** @type {{ index: number; cells: number; header: number }[]} */
  const rows = []
  /** @type {string | undefined} */
  let fence
  /** @type {number | undefined} */
  let header
  lines.forEach((line, index) => {
    const fenced = fence !== undefined
    fence = fenceAfter(fence, line)
    const previous = lines[index - 1] ?? ""
    if (fenced || fence !== undefined || !line.includes("|")) header = undefined
    else if (header !== undefined) rows.push({ index, cells: cellCount(line), header })
    else if (isDelimiter(line, previous)) header = cellCount(previous)
  })
  return rows
}

/**
 * Every row of a table in `text` whose cells differ from its header's, outside fenced code, with
 * its line: past the header's, GFM drops a cell and its words; short of it, GFM pads empty cells.
 * @param {string} text
 * @param {string} file the file's path, for the words
 * @returns {string[]}
 */
export function tableRowFindings(text, file) {
  return tableRows(text.split("\n"))
    .filter(({ cells, header }) => cells !== header)
    .map(
      ({ index, cells, header }) =>
        `${file}:${String(index + 1)} has ${String(cells)} cells where its table's header has ` +
        `${String(header)}: GitHub splits a cell at every pipe a backslash does not escape, ` +
        "a code span's too, and drops a cell past the header's. Escape the pipe (\\|) or " +
        "write the words without it",
    )
}
