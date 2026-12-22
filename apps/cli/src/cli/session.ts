/**
 * The resolved setting of one command run: configuration (flag > env > profile > default), output
 * format, HTTP client and target. Shared by operation commands, `api` and `ping`.
 */

import { type AuthDeps, createAuthProvider } from "../auth/index.js"
import { withAuthNote } from "../auth/note.js"
import type { OAuthDeps } from "../auth/oauth/types.js"
import { pathModule, tokenDirectory, tokenPath } from "../config/file.js"
import { isSecretHeader } from "../config/headers.js"
import { plainHttpHost } from "../config/oauth.js"
import { profileNotice } from "../config/no-profile.js"
import { resolveConfig } from "../config/resolve.js"
import { unusedTokenNote } from "../config/resolve-bearer.js"
import { dialectOfFlavor } from "../config/surface.js"
import {
  type ConfigFlags,
  ENV,
  type LoadedConfig,
  type OutputFormat,
  type ResolvedConfig,
} from "../config/types.js"
import { type Client, createClient } from "../http/client.js"
import type { GuardOptions } from "../operation/guards.js"
import type { Target } from "../operation/request.js"
import type { RenderOptions } from "../output/render.js"
import { parseFieldList } from "../output/fields.js"
import type { Runtime } from "../runtime.js"
import { loadConfig } from "./config-files.js"
import type { CliContext } from "./context.js"
import { configFlags, type GlobalOptions } from "./globals.js"
import { maxWidthOf, terminalFormat } from "./output-format.js"
import { checkStdinUse, readStdinPassword, TOKEN } from "./stdin-password.js"
import { traceWriter } from "./trace.js"
import { writeNotes } from "./write-log.js"

export interface Session {
  readonly globals: GlobalOptions
  readonly config: ResolvedConfig
  /** The user's config file, or the one named by `--config` / PULSE_CLI_CONFIG. */
  readonly configPath: string
  /** The project file in effect, if any. */
  readonly projectPath: string | undefined
  /** The profiles the command sees: the config file and the project file merged. */
  readonly file: LoadedConfig | undefined
  readonly format: OutputFormat
  readonly pretty: boolean
  readonly fields: readonly string[] | undefined
}

export interface SessionOptions {
  /** `--body -`: stdin holds the body, so `--auth-password-stdin` and `--auth-token-stdin` are refused. */
  readonly bodyFromStdin?: boolean
  /** `pulse auth login|status`: hints never suggest switching OAuth off. */
  readonly authCommand?: boolean
}

/** Writes `profileNotice` on stderr: a URL without `--profile` left out the user's PULSE_CLI_PROFILE. */
export function warnOfLeftOutProfile(flags: ConfigFlags, runtime: Runtime): void {
  const notice = profileNotice(flags, runtime.env)
  if (notice !== undefined) runtime.stderr.write(notice)
}

/**
 * Resolves the configuration and records the output format for error rendering. Reads the
 * password from stdin for `--auth-password-stdin` and the token for `--auth-token-stdin`;
 * `bodyFromStdin` (`--body -`) refuses both. Warns on stderr first when a URL leaves out the
 * PULSE_CLI_PROFILE the user set (`profileNotice`), from the flags and the environment alone, so
 * the warning also stands before an error of the resolution.
 */
export async function openSession(
  context: CliContext,
  globals: GlobalOptions,
  options: SessionOptions = {},
): Promise<Session> {
  const { runtime } = context
  const { authPasswordStdin, authTokenStdin } = globals
  warnOfLeftOutProfile(configFlags(globals), runtime)
  checkStdinUse({
    password: authPasswordStdin,
    token: authTokenStdin,
    body: options.bodyFromStdin === true,
  })
  const files = await loadConfig(runtime, globals.config)
  const password = authPasswordStdin ? await readStdinPassword(runtime) : undefined
  const token = authTokenStdin ? await readStdinPassword(runtime, TOKEN) : undefined
  const flags = configFlags(globals, { password, token })
  const config = resolveConfig(flags, runtime.env, files.config, {
    authCommand: options.authCommand === true,
  })
  const format = config.output ?? terminalFormat(runtime)
  context.state.format = format
  return {
    globals,
    config,
    configPath: files.path,
    projectPath: files.project?.path,
    file: files.config,
    format,
    pretty: globals.pretty || runtime.stdout.isTTY,
    fields: parseFieldList(globals.fields),
  }
}

export function targetOf(session: Session): Target {
  const { url, engine, headers } = session.config
  return engine === undefined ? { baseUrl: url, headers } : { baseUrl: url, engine, headers }
}

/**
 * What OAuth needs from the runtime: fetch, files, clock, lock, the token directory and the
 * request timeout; with `--verbose` token requests are traced like engine requests.
 */
export function oauthDeps(
  runtime: Runtime,
  options: { readonly timeoutMs: number; readonly verbose: boolean; readonly showSecrets: boolean },
): OAuthDeps {
  const tokenDir = tokenDirectory(runtime.env, runtime)
  const deps: OAuthDeps = {
    fetch: runtime.fetch,
    fs: runtime.fs,
    now: () => runtime.now(),
    withLock: (path, holdMs, action) => runtime.withLock(path, holdMs, action),
    tokenDir,
    tokenPath: (fileName) => tokenPath(tokenDir, fileName, runtime.platform),
    timeoutMs: options.timeoutMs,
  }
  return options.verbose
    ? { ...deps, trace: traceWriter(runtime.stderr, options.showSecrets) }
    : deps
}

/** `oauthDeps` for a resolved session. */
export function sessionOAuthDeps(session: Session, runtime: Runtime): OAuthDeps {
  const { verbose, showSecrets } = session.globals
  return oauthDeps(runtime, { timeoutMs: session.config.timeoutMs, verbose, showSecrets })
}

/**
 * The directory whose commands share the cached token of PULSE_CLI_TOKEN_COMMAND: the directory of
 * the project file in effect (an agent moving between the services of a repository fetches one
 * token), else the working directory.
 */
export function tokenScope(projectPath: string | undefined, runtime: Runtime): string {
  return projectPath === undefined ? runtime.cwd : pathModule(runtime.platform).dirname(projectPath)
}

/** What every auth provider of a session needs: `sessionOAuthDeps`, the shell and its scope. */
export function sessionAuthDeps(session: Session, runtime: Runtime): AuthDeps {
  return {
    ...sessionOAuthDeps(session, runtime),
    runCommand: (command, options) => runtime.runCommand(command, options),
    scope: tokenScope(session.projectPath, runtime),
    dialect: dialectOfFlavor(session.config.flavor),
  }
}

/** What a Bearer token of an auth type is called in the plain http warning. */
const BEARER_TOKENS: Readonly<Record<string, string>> = {
  oauth: "the OAuth access token",
  bearer: "the bearer token",
  clientCredentials: "the client's access token",
}

/**
 * The warning for a Bearer token (OAuth, client credentials or a token from elsewhere) over plain
 * http to a host beyond loopback: the token is readable and reusable on the way (RFC 6750 §5.3:
 * clients MUST use TLS). A warning, not a refusal as on the MCP server, as on Camunda 7. Not for
 * --dry-run (nothing is sent).
 */
function plainHttpWarning(session: Session): string | undefined {
  const { config, globals } = session
  const token = BEARER_TOKENS[config.auth.type]
  if (token === undefined || globals.dryRun) return undefined
  const host = plainHttpHost(config.url)
  return host === undefined
    ? undefined
    : `Warning: pulse sends ${token} over plain http to ${host}; anyone on the network path can read and reuse it. Use https:// for the engine URL (RFC 6750 §5.3).`
}

/**
 * The note for auth failures when PULSE_CLI_TOKEN is set but Basic auth or OAuth won;
 * with type none the provider's `off` reason says it already.
 */
function unusedNote(config: ResolvedConfig): string | undefined {
  const { unusedToken } = config
  return unusedToken === undefined || config.auth.type === "none"
    ? undefined
    : unusedTokenNote(unusedToken)
}

/**
 * The engine client of a command: the resolved configuration mapped onto the transport's
 * connection (`createClient`: the URL, the auth provider's credential, the timeout, the secret
 * ones of the extra headers), with the `--verbose` trace, which shows the secrets only with
 * `--show-secrets`, and the log of writes. The auth provider reads the token cache lazily (OAuth).
 */
export function clientOf(session: Session, runtime: Runtime): Client {
  const { config, globals } = session
  const warning = plainHttpWarning(session)
  if (warning !== undefined) runtime.stderr.write(`${warning}\n`)
  const provider = createAuthProvider(config.auth, sessionAuthDeps(session, runtime))
  const trace = globals.verbose
    ? { trace: traceWriter(runtime.stderr, globals.showSecrets), showSecrets: globals.showSecrets }
    : {}
  const noteWrites = writeNotes(config, runtime)
  return createClient({
    url: config.url,
    fetch: runtime.fetch,
    auth: withAuthNote(provider, unusedNote(config)),
    timeoutMs: config.timeoutMs,
    now: () => runtime.now(),
    headers: config.headers,
    isSecretHeader,
    ...trace,
    ...(noteWrites === undefined ? {} : { noteWrites }),
  })
}

/** Where read-only mode was switched on, for the READ_ONLY hint. */
export function readOnlySource(config: ResolvedConfig): string | undefined {
  switch (config.sources.readOnly) {
    case "flag":
      return "--read-only"
    case "env":
      return ENV.readOnly
    case "profile":
      return `profile "${config.profile ?? ""}"`
    case "default":
      return undefined
  }
}

export function guardsOf(session: Session): GuardOptions {
  const source = readOnlySource(session.config)
  return {
    readOnly: session.config.readOnly,
    ...(source === undefined ? {} : { readOnlySource: source }),
    yes: session.globals.yes,
    dryRun: session.globals.dryRun,
  }
}

/** Render options for results; `unwrap` is the XML property of the operation, if it applies. */
export function renderOptionsOf(
  session: Session,
  runtime: Runtime,
  unwrap?: string,
): RenderOptions {
  return {
    format: session.format,
    pretty: session.pretty,
    fields: session.fields,
    maxWidth: maxWidthOf(runtime),
    unwrap,
    showSecrets: session.globals.showSecrets,
    baseUrl: session.config.url,
  }
}
