/**
 * The credentials the recorder's client sends a server (scripts/pulse-client.ts, which
 * `pnpm record` and the live `pnpm dev` connect through): `MCP_TOKEN`, a bearer token, and each
 * `MCP_HEADER_<NAME>`, a header of its own for a server that signs in by one
 * (`MCP_HEADER_X_API_KEY` sends `x-api-key`, an underscore of the name a hyphen), to the page's
 * own connector; to another of `CONNECTORS` (src/page.config.ts) `MCP_TOKEN_<ID>` and each
 * `MCP_HEADER_<ID>__<NAME>`, its id in capitals and two underscores before the header's name
 * (`MCP_HEADER_CRM__X_API_KEY`), which no header's name holds. Each goes only
 * over TLS (RFC 6750 §5.3), or over plain http to one of the loopback hosts, Pulse's one loopback
 * definition, which the Pulse profiles hold their credentials to (`isLoopbackHost` of
 * `@miragon/pulse-profile`). No line the client, the recorder or the dev server writes holds a
 * credential's value of any connector, no answer the live page reads and no recording does: `mask`
 * and `maskAnswer` write the variable's name in its place and `heldIn` says where an answer holds
 * one, as scripts/credential-mask.ts finds a value.
 */
import { isLoopbackHost } from "@miragon/pulse-profile"
import { credentialMask, type CredentialMask, type CredentialValue } from "./credential-mask.ts"

export { isLoopbackHost }

/** The id of the page's own connector in `CONNECTORS`, whose variables name no id. */
export const OWN_CONNECTOR = "page"

/** The variables that reach one connector: its address, its bearer token, its headers' prefix. */
export interface ConnectorVariables {
  readonly url: string
  readonly token: string
  readonly header: string
}

/** What an id of `CONNECTORS` is: lower-case letters and digits, words joined by one underscore. */
const CONNECTOR_ID = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/

/**
 * The variables of connector `id`: `MCP_URL`, `MCP_TOKEN` and `MCP_HEADER_<NAME>` of the page's
 * own; `MCP_URL_<ID>`, `MCP_TOKEN_<ID>` and `MCP_HEADER_<ID>__<NAME>` of another.
 */
export function variablesOf(id: string = OWN_CONNECTOR): ConnectorVariables {
  if (id === OWN_CONNECTOR) return { url: "MCP_URL", token: "MCP_TOKEN", header: "MCP_HEADER_" }
  const name = id.toUpperCase()
  return { url: `MCP_URL_${name}`, token: `MCP_TOKEN_${name}`, header: `MCP_HEADER_${name}__` }
}

/** Why `id` names no connector's variables, else null: one an id of `CONNECTORS` cannot be. */
export function connectorIdRefusal(id: string): string | null {
  if (CONNECTOR_ID.test(id)) return null
  return (
    `CONNECTORS of src/page.config.ts names ${JSON.stringify(id)}: write an id in lower-case ` +
    "letters and digits, words joined by one underscore (acme_crm), which its variables take in " +
    "capitals (MCP_URL_ACME_CRM)."
  )
}

/** The variables that set a header credential of the page's own connector: `MCP_HEADER_<NAME>`. */
const HEADER_PREFIX = "MCP_HEADER_"

/** A header's name in a variable: letters and digits, an underscore for each hyphen. */
const HEADER_NAME = /^[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*$/
/** What a credential's value may hold: visible ASCII and the space, no line break. */
const HEADER_VALUE = /^[\x20-\x7e]+$/

/** One credential: the variable that sets it, the header it goes in and its value. */
interface Credential {
  readonly variable: string
  readonly header: string
  readonly value: string
}

/**
 * The credentials an environment sets for one connector, as the client sends them, and their
 * mask: a line or an answer without the value of any connector's credential (`mask`,
 * `maskAnswer`), and where an answer holds one (`heldIn`).
 */
export interface Credentials extends CredentialMask {
  /** The headers to send, by their names; none without a credential. */
  readonly headers: Readonly<Record<string, string>>
  /** The variables that set them: the bearer token's first, then each header's. */
  readonly variables: readonly string[]
  /** Why a credential cannot go out at all, one line each, naming its variable, never its value. */
  readonly refusals: readonly string[]
}

/**
 * Whether `variable` sets a header of the connector whose variables are `variables`: another
 * connector takes `MCP_HEADER_<ID>__<NAME>`, the page's own every other `MCP_HEADER_…` but those
 * of the ids `ids` names.
 */
function setsHeaderOf(variable: string, variables: ConnectorVariables, ids: readonly string[]) {
  if (!variable.startsWith(variables.header)) return false
  if (variables.header !== HEADER_PREFIX) return true
  return !ids.some((id) => id !== OWN_CONNECTOR && variable.startsWith(variablesOf(id).header))
}

/** Each credential `env` sets for the connector of `variables`, and why one cannot go out. */
function credentialsIn(
  env: NodeJS.ProcessEnv,
  variables: ConnectorVariables,
  ids: readonly string[],
) {
  const credentials: Credential[] = []
  const refusals: string[] = []
  const token = env[variables.token]?.trim()
  if (token) credentials.push({ variable: variables.token, header: "authorization", value: token })
  const headers = Object.keys(env)
    .filter((variable) => setsHeaderOf(variable, variables, ids) && env[variable]?.trim())
    .sort()
  for (const variable of headers) {
    const name = variable.slice(variables.header.length)
    if (!HEADER_NAME.test(name)) {
      refusals.push(
        `${variable} names no header: write its name in letters and digits, an underscore for ` +
          "each hyphen (MCP_HEADER_X_API_KEY sends x-api-key).",
      )
      continue
    }
    const header = name.toLowerCase().replaceAll("_", "-")
    credentials.push({ variable, header, value: env[variable]?.trim() ?? "" })
  }
  return { credentials, refusals }
}

/** Two variables that set one header, and a value no header can carry, one line each. */
function clashes(credentials: readonly Credential[]): string[] {
  const refusals: string[] = []
  const seen = new Map<string, string>()
  for (const { variable, header, value } of credentials) {
    if (!HEADER_VALUE.test(value)) {
      refusals.push(
        `${variable} holds a character a header cannot carry (a line break, say, or a letter ` +
          "beyond ASCII): set it as the server issued it.",
      )
    }
    const other = seen.get(header)
    if (other !== undefined) {
      refusals.push(`${other} and ${variable} both set the ${header} header: set one of them.`)
    }
    seen.set(header, variable)
  }
  return refusals
}

/**
 * Every credential `env` sets, of whichever connector: each bearer token (`MCP_TOKEN`,
 * `MCP_TOKEN_<ID>`) and each header (`MCP_HEADER_…`), an empty variable none. The mask holds them
 * all, so no connector's credential reaches a line or a recording through another's.
 */
function everyCredential(env: NodeJS.ProcessEnv): CredentialValue[] {
  return Object.keys(env)
    .filter((variable) => /^MCP_TOKEN(?:_|$)|^MCP_HEADER_/.test(variable))
    .sort()
    .flatMap((variable) => {
      const value = env[variable]?.trim()
      return value ? [{ variable, value }] : []
    })
}

/**
 * The credentials `env` sets for connector `id` (`ids`, every other id of `CONNECTORS`): its
 * bearer token as `authorization: Bearer <token>`, each header variable as its header; an empty
 * variable sets none. A name that is no header, a value no header can carry and two variables of
 * one header are refused, naming the variables. The mask holds every connector's credentials.
 */
export function credentialsOf(
  env: NodeJS.ProcessEnv,
  id: string = OWN_CONNECTOR,
  ids: readonly string[] = [],
): Credentials {
  const variables = variablesOf(id)
  const { credentials, refusals } = credentialsIn(env, variables, ids)
  refusals.push(...clashes(credentials))
  const headers = Object.fromEntries(
    credentials.map(({ variable, header, value }) => [
      header,
      variable === variables.token ? `Bearer ${value}` : value,
    ]),
  )
  const named = credentials.map(({ variable }) => variable)
  return { headers, variables: named, refusals, ...credentialMask(everyCredential(env)) }
}

/** The variables `names` as one list in words: `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

/**
 * Why the client refuses to send the credentials of `variables` to `url`, the address `address`
 * sets (`MCP_URL`, `MCP_URL_<ID>`): plain http to a host beyond the loopback interface would carry
 * them unencrypted. Null when it may (none, https, or a loopback host). The refusal names the host
 * and the variables, never a value.
 */
export function clearTextCredentialRefusal(
  url: URL,
  variables: readonly string[],
  address = "MCP_URL",
): string | null {
  if (variables.length === 0 || url.protocol !== "http:" || isLoopbackHost(url.hostname)) {
    return null
  }
  const [verb, them] = variables.length === 1 ? ["is", "its value"] : ["are", "their values"]
  return (
    `${listed(variables)} ${verb} set, but ${address} is plain http to ${url.host}, so ${them} ` +
    `would cross the network unencrypted. Use an https address for ${address}, or a loopback ` +
    "host (localhost, 127.0.0.1, [::1])."
  )
}
