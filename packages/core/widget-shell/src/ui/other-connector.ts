import { OTHER_CONNECTOR_CODE } from "./describe-error.js"

/**
 * The refusal of a caller that reaches one server, of a call that names another connection
 * (`ToolCallOptions.connector`), before anything is sent: its code, never its text, makes it one,
 * which `describeError` words (`otherConnector`) and no retry changes.
 */
export function otherConnectorRefusal(message: string): Error {
  return Object.assign(new Error(message), { code: OTHER_CONNECTOR_CODE })
}

/**
 * Whether a view in a chat refuses a call: it reads the server that shows it alone, which it knows
 * by the name `own` only where its mount names one (`mountViews`' `connector`). A call that names
 * no connector, or that one, reaches the host; any other is refused, never sent to this server's
 * tool of the same name (`ExtAppsViewHost`, and `TestViewHost` in a chat).
 */
export function chatRefusalOf(
  tool: string,
  connector: string | undefined,
  own: string | undefined,
): Error | undefined {
  if (connector === undefined || connector === own) return undefined
  return otherConnectorRefusal(
    `A view in a chat reads its own server only, so ${tool} on ${connector} was not called.`,
  )
}
