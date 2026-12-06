import type { KeyboardEvent } from "react"

/**
 * Whether a key sends what a view's entry holds, as Enter in a form's text entry submits it. A view
 * holds no form: a host's sandbox without allow-forms blocks a form's submission without an event,
 * so its writes send from their button's click and from this key (#605). Only in an entry (a
 * button and a select take Enter themselves), and not while an input method composes.
 */
export function isEnterToSend(event: KeyboardEvent<HTMLElement>): boolean {
  return (
    event.key === "Enter" &&
    !event.nativeEvent.isComposing &&
    event.target instanceof HTMLInputElement
  )
}
