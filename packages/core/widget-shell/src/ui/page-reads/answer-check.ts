/**
 * A page's check of an answer (`PageCallOptions.schema`, a Standard Schema validator): the
 * answer's type described once, and an answer the page cannot read refused as what it is, an
 * unexpected answer of the connection that sent it.
 */
import { thrownText } from "../thrown-text.js"
import { UnexpectedAnswerError } from "../unexpected-answer.js"
import type { StandardSchemaIssue, StandardSchemaV1 } from "./standard-schema.js"

/** Where a checked answer came from: the tool and the connection, as the page knows it. */
export interface AnswerSite {
  readonly tool: string
  readonly connector?: string | undefined
}

/** How many issues "Details" writes out; the rest it counts. */
const SHOWN_ISSUES = 10

/**
 * An issue as "Details" says it, in no language of the kit's own: its path from the tool's answer,
 * the tool and the keys joined by dots (`crm_accounts.rows.0.revenue`), then the validator's
 * message.
 */
function issueText(tool: string, { path = [], message }: StandardSchemaIssue): string {
  const keys = path.map((step) => String(typeof step === "object" ? step.key : step))
  return `${[tool, ...keys].join(".")}: ${message}`
}

/**
 * The issues as "Details" shows them, each on a line, at most ten and the rest counted (`… +2`);
 * the tool alone where the check said nothing. Only the tool's name and the validator's words, so
 * a German page shows no English of the kit's.
 */
function issuesText(tool: string, issues: readonly StandardSchemaIssue[]): string {
  const lines = issues.slice(0, SHOWN_ISSUES).map((issue) => issueText(tool, issue))
  const more = issues.length - lines.length
  if (more > 0) lines.push(`… +${more}`)
  return lines.length > 0 ? lines.join("\n") : tool
}

/**
 * An answer the read's check refused (`PageCallOptions.schema`): an `UnexpectedAnswerError` of its
 * connection, which `describeError` words as an `unexpectedAnswer` that no retry changes, since
 * the call keeps the answer 30 s; its issues, each with its path, only under "Details".
 */
export class AnswerShapeError extends UnexpectedAnswerError {
  /** The tool whose answer was refused. */
  readonly tool: string
  /** What the check found, as the validator said it. */
  readonly issues: readonly StandardSchemaIssue[]

  constructor(site: AnswerSite, issues: readonly StandardSchemaIssue[]) {
    super(issuesText(site.tool, issues), site.connector)
    this.name = "AnswerShapeError"
    this.tool = site.tool
    this.issues = issues
  }
}

/**
 * The output `schema` gives for `answer`; an `AnswerShapeError` of `site` where it refuses the
 * answer, or throws on it (its text the one issue, none where the throw has none).
 */
export async function checkedAnswer<T>(
  schema: StandardSchemaV1<unknown, T>,
  answer: unknown,
  site: AnswerSite,
): Promise<T> {
  let result
  try {
    result = await schema["~standard"].validate(answer)
  } catch (thrown) {
    const text = thrownText(thrown)
    throw new AnswerShapeError(site, text === null ? [] : [{ message: text }])
  }
  if (result.issues) throw new AnswerShapeError(site, result.issues)
  return result.value
}
