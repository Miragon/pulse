/**
 * The credentials the recorder's client sends a server (scripts/pulse-client.ts, which
 * `pnpm record` and the live `pnpm dev` connect through): `MCP_TOKEN`, a bearer token, and each
 * `MCP_HEADER_<NAME>`, a header of its own for a server that signs in by one
 * (`MCP_HEADER_X_API_KEY` sends `x-api-key`, an underscore of the name a hyphen). Each goes only
 * over TLS (RFC 6750 §5.3), or over plain http to one of the loopback hosts, Pulse's one loopback
 * definition, which the Pulse profiles hold their credentials to (`isLoopbackHost` of
 * `@miragon/pulse-profile`). No line the client, the recorder or the dev server writes holds a
 * credential's value, no answer the live page reads and no recording does: `mask` and
 * `maskAnswer` write the variable's name in its place and `heldIn` says where an answer holds one,
 * as scripts/credential-mask.ts finds a value.
 */
import { isLoopbackHost } from "@miragon/pulse-profile"
import { credentialMask, type CredentialMask } from "./credential-mask.ts"

export { isLoopbackHost }

/** The variables that set a header credential: `MCP_HEADER_<NAME>`. */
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
 * The credentials an environment sets, as the client sends them, and their mask: a line or an
 * answer without their values (`mask`, `maskAnswer`), and where an answer holds one (`heldIn`).
 */
export interface Credentials extends CredentialMask {
  /** The headers to send, by their names; none without a credential. */
  readonly headers: Readonly<Record<string, string>>
  /** The variables that set them: `MCP_TOKEN` first, then each `MCP_HEADER_<NAME>`. */
  readonly variables: readonly string[]
  /** Why a credential cannot go out at all, one line each, naming its variable, never its value. */
  readonly refusals: readonly string[]
}

/** Each credential `env` sets, and why one of them cannot go out. */
function credentialsIn(env: NodeJS.ProcessEnv) {
  const credentials: Credential[] = []
  const refusals: string[] = []
  const token = env.MCP_TOKEN?.trim()
  if (token) credentials.push({ variable: "MCP_TOKEN", header: "authorization", value: token })
  const headers = Object.keys(env)
    .filter((variable) => variable.startsWith(HEADER_PREFIX) && env[variable]?.trim())
    .sort()
  for (const variable of headers) {
    const name = variable.slice(HEADER_PREFIX.length)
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
 * The credentials `env` sets: `MCP_TOKEN` as `authorization: Bearer <token>`, each
 * `MCP_HEADER_<NAME>` as its header; an empty variable sets none. A name that is no header, a value
 * no header can carry and two variables of one header are refused, naming the variables.
 */
export function credentialsOf(env: NodeJS.ProcessEnv): Credentials {
  const { credentials, refusals } = credentialsIn(env)
  refusals.push(...clashes(credentials))
  const headers = Object.fromEntries(
    credentials.map(({ variable, header, value }) => [
      header,
      variable === "MCP_TOKEN" ? `Bearer ${value}` : value,
    ]),
  )
  const variables = credentials.map(({ variable }) => variable)
  return { headers, variables, refusals, ...credentialMask(credentials) }
}

/** The variables `names` as one list in words: `A`, `A and B`, `A, B and C`. */
const listed = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`

/**
 * Why the client refuses to send the credentials of `variables` to `url`: plain http to a host
 * beyond the loopback interface would carry them unencrypted. Null when it may (none, https, or a
 * loopback host). The refusal names the host and the variables, never a value.
 */
export function clearTextCredentialRefusal(url: URL, variables: readonly string[]): string | null {
  if (variables.length === 0 || url.protocol !== "http:" || isLoopbackHost(url.hostname)) {
    return null
  }
  const [verb, them] = variables.length === 1 ? ["is", "its value"] : ["are", "their values"]
  return (
    `${listed(variables)} ${verb} set, but MCP_URL is plain http to ${url.host}, so ${them} ` +
    "would cross the network unencrypted. Use an https address for MCP_URL, or a loopback host " +
    "(localhost, 127.0.0.1, [::1])."
  )
}
