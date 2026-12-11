/**
 * Global options: registered on every operation command, `api` and `ping`, shown
 * under "Global Options:" in the help. `GLOBAL_OPTION_FLAGS` must equal `GLOBAL_FLAGS` of the
 * catalog generator (scripts/catalog/flags.ts), which keeps body field flags clear of them.
 */

import { type Command, Option } from "commander"
import {
  AUTH_TYPES,
  type ConfigFlags,
  DEFAULT_FLAVOR,
  FLAVORS,
  OUTPUT_FORMATS,
} from "../config/types.js"
import { compact } from "../util.js"
import { offerValues } from "./help.js"
import { collect } from "./options.js"

export interface GlobalOptionSpec {
  /** Long flag without dashes. */
  readonly long: string
  /** Short flag letter. */
  readonly short?: string
  /** Placeholder of the option argument; absent for flags without one. */
  readonly value?: string
  readonly repeatable?: boolean
  /** The allowed values, offered by shell completion; the CLI validates them itself. */
  readonly values?: readonly string[]
  readonly description: string
}

export const GLOBAL_GROUP = "Global Options:"

export const GLOBAL_OPTIONS: readonly GlobalOptionSpec[] = [
  {
    long: "url",
    value: "<url>",
    description:
      "REST API root, e.g. http://localhost:8080/engine-rest (env PULSE_CLI_URL); without --profile, either selects no profile",
  },
  {
    long: "engine",
    value: "<name>",
    description: "Named process engine, adds /engine/<name> to the path (env PULSE_CLI_ENGINE)",
  },
  {
    long: "flavor",
    value: "<name>",
    values: FLAVORS,
    description: `Engine product: ${FLAVORS.join(", ")}; default ${DEFAULT_FLAVOR} (env PULSE_CLI_FLAVOR)`,
  },
  {
    long: "profile",
    value: "<name>",
    description: "Profile of the config file (env PULSE_CLI_PROFILE)",
  },
  { long: "config", value: "<path>", description: "Config file location (env PULSE_CLI_CONFIG)" },
  {
    long: "output",
    short: "o",
    value: "<format>",
    values: OUTPUT_FORMATS,
    description: "json or table; default: table on a terminal, else json (env PULSE_CLI_OUTPUT)",
  },
  {
    long: "fields",
    value: "<list>",
    description:
      "Comma separated fields to keep, e.g. id,name,variables.amount; also table columns",
  },
  { long: "pretty", description: "Indent JSON output (default on a terminal)" },
  { long: "dry-run", description: "Print the request instead of sending it" },
  { long: "yes", short: "y", description: "Confirm delete and bulk operations" },
  {
    long: "read-only",
    description: "Refuse every operation that is not a read (env PULSE_CLI_READ_ONLY)",
  },
  {
    long: "timeout",
    value: "<ms>",
    description: "Request timeout in milliseconds, default 30000 (env PULSE_CLI_TIMEOUT)",
  },
  {
    long: "header",
    short: "H",
    value: "<header>",
    repeatable: true,
    description: 'Extra request header "Name: value"; repeatable',
  },
  {
    long: "auth",
    value: "<type>",
    values: AUTH_TYPES,
    description:
      "Authentication: none, basic, oauth, bearer or clientCredentials; a username alone selects basic, a token bearer (env PULSE_CLI_AUTH)",
  },
  {
    long: "auth-user",
    value: "<name>",
    description: "Username for Basic auth (env PULSE_CLI_USERNAME)",
  },
  {
    long: "auth-password-stdin",
    description:
      "Read the Basic auth password from the first line of stdin (env PULSE_CLI_PASSWORD)",
  },
  {
    long: "auth-token-stdin",
    description: "Read the bearer token from the first line of stdin (env PULSE_CLI_TOKEN)",
  },
  { long: "verbose", description: "Trace requests and responses on stderr" },
  { long: "out-file", value: "<path>", description: "Write the response body to a file" },
  {
    long: "show-secrets",
    description: "Do not mask secret headers and passwords in dry-run, verbose and config output",
  },
  { long: "help", short: "h", description: "Display help for command" },
]

/** Long flag names of the global options, in help order. */
export const GLOBAL_OPTION_FLAGS: readonly string[] = GLOBAL_OPTIONS.map((spec) => spec.long)

/** Values of the global options; flags that were not given are absent or false. */
export interface GlobalOptions {
  readonly url?: string
  readonly engine?: string
  readonly flavor?: string
  readonly profile?: string
  readonly config?: string
  readonly output?: string
  readonly fields?: string
  readonly timeout?: string
  readonly outFile?: string
  readonly auth?: string
  readonly authUser?: string
  readonly headers: readonly string[]
  readonly pretty: boolean
  readonly dryRun: boolean
  readonly yes: boolean
  readonly readOnly: boolean
  readonly verbose: boolean
  readonly showSecrets: boolean
  readonly authPasswordStdin: boolean
  readonly authTokenStdin: boolean
}

/** commander flags of a spec, e.g. `-o, --output <format>`. */
export function optionFlags(spec: GlobalOptionSpec): string {
  const short = spec.short === undefined ? "" : `-${spec.short}, `
  const value = spec.value === undefined ? "" : ` ${spec.value}`
  return `${short}--${spec.long}${value}`
}

function createOption(spec: GlobalOptionSpec, group: string): Option {
  const option = new Option(optionFlags(spec), spec.description).helpGroup(group)
  if (spec.values !== undefined) offerValues(option, spec.values)
  return spec.repeatable === true ? option.argParser(collect) : option
}

/**
 * Registers global options on a command: all of them by default, or the named subset (config
 * commands). `group` is the help heading.
 */
export function addGlobalOptions(
  command: Command,
  names: readonly string[] = GLOBAL_OPTION_FLAGS,
  group: string = GLOBAL_GROUP,
): Command {
  for (const spec of GLOBAL_OPTIONS.filter((candidate) => names.includes(candidate.long))) {
    const option = createOption(spec, group)
    if (spec.long === "help") command.addHelpOption(option)
    else command.addOption(option)
  }
  return command
}

/** Reads the global option values of a parsed command. */
export function readGlobals(command: Command): GlobalOptions {
  const opts = command.opts<Record<string, unknown>>()
  const text = (key: string) => {
    const value = opts[key]
    return typeof value === "string" ? value : undefined
  }
  const flag = (key: string) => opts[key] === true
  return {
    ...compact({
      url: text("url"),
      engine: text("engine"),
      flavor: text("flavor"),
      profile: text("profile"),
      config: text("config"),
      output: text("output"),
      fields: text("fields"),
      timeout: text("timeout"),
      outFile: text("outFile"),
      auth: text("auth"),
      authUser: text("authUser"),
    }),
    headers: Array.isArray(opts.header) ? (opts.header as string[]) : [],
    pretty: flag("pretty"),
    dryRun: flag("dryRun"),
    yes: flag("yes"),
    readOnly: flag("readOnly"),
    verbose: flag("verbose"),
    showSecrets: flag("showSecrets"),
    authPasswordStdin: flag("authPasswordStdin"),
    authTokenStdin: flag("authTokenStdin"),
  }
}

/** What `--auth-password-stdin` and `--auth-token-stdin` read from stdin. */
export interface StdinSecrets {
  readonly password?: string | undefined
  readonly token?: string | undefined
}

/** The config related global options as input for `resolveConfig`, with the stdin secrets. */
export function configFlags(globals: GlobalOptions, secrets: StdinSecrets = {}): ConfigFlags {
  return compact({
    url: globals.url,
    engine: globals.engine,
    flavor: globals.flavor,
    profile: globals.profile,
    output: globals.output,
    timeout: globals.timeout,
    headers: globals.headers.length > 0 ? globals.headers : undefined,
    readOnly: globals.readOnly ? true : undefined,
    auth: globals.auth,
    authUser: globals.authUser,
    authPassword: secrets.password,
    authToken: secrets.token,
  })
}
