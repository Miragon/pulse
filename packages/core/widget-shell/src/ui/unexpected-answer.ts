import { thrownText } from "./thrown-text.js"

/**
 * An answer a page cannot show: the content of a section threw on its read's answer
 * (`useSectionRead` hands pulse-ui's `SectionState` the words for it). `describeError` words it
 * as an `unexpectedAnswer`, which no retry changes; what was thrown is its `cause`, and its text
 * (an error's or an object's message, a thrown string; empty for anything else) the message,
 * which only "Details" shows.
 */
export class UnexpectedAnswerError extends Error {
  constructor(thrown: unknown) {
    super(thrownText(thrown) ?? "", { cause: thrown })
    this.name = "UnexpectedAnswerError"
  }
}
