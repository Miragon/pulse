import { thrownText } from "./thrown-text.js"

/**
 * An answer a page cannot show: the content of a section threw on its read's answer
 * (`useSectionRead` hands pulse-ui's `SectionState` the words for it), or the read's check refused
 * it (`AnswerShapeError`). `describeError` words it as an `unexpectedAnswer` of `connector`, the
 * connection the answer came from by the name the page knows it under (none where the page does
 * not know it: "the data source"), which no retry changes; what was thrown is its `cause`, and its
 * text (an error's or an object's message, a thrown string; empty for anything else) the message,
 * which only "Details" shows.
 */
export class UnexpectedAnswerError extends Error {
  /** The connection the answer came from, by the name the page knows it under; none if unknown. */
  readonly connector: string | undefined

  constructor(thrown: unknown, connector?: string) {
    super(thrownText(thrown) ?? "", { cause: thrown })
    this.name = "UnexpectedAnswerError"
    this.connector = connector
  }
}
