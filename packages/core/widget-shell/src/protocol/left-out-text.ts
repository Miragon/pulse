/**
 * The words a recording keeps in place of free text it leaves out (`recordToolCalls` without
 * `keepText`): one numbered placeholder per distinct text. The writer numbers them
 * (src/ui/recorded-answer.ts), and the check of a copy's recording (`toolCallFindings` of
 * `./testing`) knows one, since a server's `enum` or `const` never names it.
 */

/** The `n`th placeholder of a recording's free text. */
export const leftOutTextOf = (n: number) => `Text left out of the recording (${String(n)})`

const LEFT_OUT = /^Text left out of the recording \(\d+\)$/

/** Whether `text` is a placeholder a recording keeps in place of free text. */
export const isLeftOutText = (text: string) => LEFT_OUT.test(text)
