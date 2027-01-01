/**
 * The usage guide for LLM agents: the core printed by `pulse guide` and the topics printed by
 * `pulse guide <topic>`, each a page of docs/cli bundled as text. `skills/pulse-cli/SKILL.md` is
 * a YAML frontmatter followed by exactly the core, which ends with the index of the topics. Every
 * `pulse` command line in the code blocks of every page is checked against the catalog and run in
 * the CLI; unit tests keep all of it true. Markdown, formatted with Prettier.
 */

import AUTH_PAGE from "../../../../docs/cli/authentication.md"
import INPUT_PAGE from "../../../../docs/cli/commands.md"
import CONFIG_PAGE from "../../../../docs/cli/configuration.md"
import OUTPUT_PAGE from "../../../../docs/cli/output-and-errors.md"
import RECIPES_PAGE from "../../../../docs/cli/recipes.md"
import WORKFLOW_PAGE from "../../../../docs/cli/workflow-commands.md"
import { closeNames } from "../util.js"

/** A topic of the agent guide, printed by `pulse guide <name>`. */
export interface GuideTopic {
  /** The word of `pulse guide <name>`: lowercase letters and dashes. */
  readonly name: string
  /** One line for the topic index of the core guide and `pulse guide --list`. */
  readonly summary: string
  /** The docs page of the topic, as markdown. */
  readonly text: string
}

/** The topics of `pulse guide <topic>`, in the order of the index. */
export const GUIDE_TOPICS: readonly GuideTopic[] = [
  {
    name: "workflow",
    summary:
      "Selection, inspect, wait, advance, retry, deploy, status and plan-migration in detail",
    text: WORKFLOW_PAGE,
  },
  {
    name: "input",
    summary: "Arguments, flags, booleans, arrays, dates, variables, request bodies, files, paging",
    text: INPUT_PAGE,
  },
  {
    name: "output",
    summary: "JSON and tables, --fields, XML, text and binary responses, --out-file, previews",
    text: OUTPUT_PAGE,
  },
  {
    name: "config",
    summary:
      "Profiles, config and project files, environment variables, engines, headers, timeouts",
    text: CONFIG_PAGE,
  },
  {
    name: "auth",
    summary:
      "Basic auth, bearer tokens and token commands, OAuth logins, client credentials, exit 4",
    text: AUTH_PAGE,
  },
  {
    name: "recipes",
    summary: "Command lines for everyday tasks: deploy, tasks, incidents, messages, history, api",
    text: RECIPES_PAGE,
  },
]

/** Shorter words match too many summaries to be worth a suggestion. */
const MIN_SEARCH_LENGTH = 3

/** The topic of a name. */
export function findGuideTopic(name: string): GuideTopic | undefined {
  return GUIDE_TOPICS.find((topic) => topic.name === name)
}

/**
 * Topics for an unknown topic name: close spellings (`oauth` → `auth`), else the topics whose name
 * or summary contains the word (`bearer` → `auth`, `variables` → `input`).
 */
export function topicSuggestions(word: string): string[] {
  const names = GUIDE_TOPICS.map((topic) => topic.name)
  const close = closeNames(word, names)
  if (close.length > 0 || word.length < MIN_SEARCH_LENGTH) return close
  const wanted = word.toLowerCase()
  return GUIDE_TOPICS.filter((topic) =>
    `${topic.name} ${topic.summary}`.toLowerCase().includes(wanted),
  ).map((topic) => topic.name)
}

const TOPIC_INDEX = GUIDE_TOPICS.map((topic) => `- \`${topic.name}\`: ${topic.summary}`).join("\n")

export const GUIDE = `# Pulse CLI: the Camunda 7 REST API from the command line

\`pulse\` calls the REST API (\`/engine-rest\`) of Camunda 7 process engines: Operaton, CIB seven
and Camunda 7 CE/EE. Every REST operation is a command generated from the OpenAPI spec:
\`pulse <group> <command> [path-args...] [options]\`; workflow commands such as
\`pulse inspect\` combine several requests. It never prompts, prints JSON when stdout is not a
terminal, reports errors as one JSON line on stderr (the last line) and uses stable exit codes.
This core guide covers everyday use, \`pulse guide <topic>\` the details of a topic (see Topics).

## Setup

If \`pulse\` is missing, try \`pulse-cli\`: the same program under its second name. Without either,
run \`npx -y @miragon/pulse-cli\` in its place or ask the user to install
it with \`npm i -g @miragon/pulse-cli\` (Node.js 22.12+). The REST API root defaults to
\`http://localhost:8080/engine-rest\`. Set it per shell, then check the connection:

\`\`\`sh
export PULSE_CLI_URL=http://localhost:8080/engine-rest
pulse ping
\`\`\`

A repository may ship its engines as profiles in a project file (\`.pulse.json\`): check
\`pulse config list\` first (scope \`project\`); without \`PULSE_CLI_URL\` a bare \`pulse ping\` then uses
its default.

Or keep each engine in a profile and pick one with \`--profile\`. Unset \`PULSE_CLI_URL\` first: beside
\`--profile\` it overrides the profile's URL (and its credentials go along), and without \`--profile\`
it uses no profile, as a \`--url\` does:

\`\`\`sh
unset PULSE_CLI_URL
pulse config set local --url http://localhost:8080/engine-rest --default
pulse config set prod --url https://camunda.example.com/engine-rest --read-only
pulse ping --profile prod
\`\`\`

- \`pulse ping\` prints \`{url, engine, reachable, version, engines, latencyMs, auth}\` (\`user\`
  too); on a Camunda 8 cluster (\`--flavor camunda8\`, a REST root ending in \`/v2\`)
  \`{url, reachable, version, latencyMs, auth}\`.
- Precedence for every setting: flag > environment variable > profile > default.
  A URL (\`--url\`, \`PULSE_CLI_URL\`) without \`--profile\` selects no profile: nothing of one applies.
  Beside \`--profile\`, a \`--url\` of another origin fails for a profile of yours that holds headers
  or credentials.
- Links to Cockpit: take \`values.cockpitUrl\` from \`pulse config show -o json\`; when it is null,
  ask the user for the Cockpit URL instead of guessing it from the engine URL.
- Profiles, project files, environment variables, named engines, headers: \`pulse guide config\`.
  Basic auth, bearer tokens, token commands, OAuth, client credentials: \`pulse guide auth\`.

## Discover, describe, preview, run

Never guess commands or flags. Look them up, preview writes, then run:

\`\`\`sh
pulse commands
pulse commands --search incident
pulse describe process-definition start
pulse process-definition start invoice --var amount=250 --dry-run
pulse process-definition start invoice --var amount=250
\`\`\`

- \`pulse commands\` lists the groups (and \`workflow\`); \`pulse commands <group>\` the commands
  of a group with method, path, effect and summary; \`--search\` finds commands whose command, alias,
  operationId, summary or path contain every word (\`--search 'process instance'\`); \`--effect\`
  filters by \`read\`, \`write\`, \`delete\` or \`bulk\`.
- \`pulse describe <group> <command>\` (or an operationId or workflow command) shows arguments,
  options, the request body schema, responses and examples (JSON when piped, text with \`-o table\`).
- \`pulse <group> <command> --help\` shows the options; \`pulse guide\` prints this guide.

## Workflow commands

Top-level commands that combine requests, so no id passes through you. They select an instance by
id, \`--business-key\` or \`--process-definition-key <key> --latest\`; \`next\` lists follow-ups:

- \`pulse inspect\`: where an instance waits and why: wait states, root incidents, variables.
- \`pulse wait\`: until the instance is idle, or \`--until ended|incident|task[:key]|activity:<id>\`.
- \`pulse advance\`: completes what it waits for: user or external task, message, timer, job.
- \`pulse retry\`: sets the retries behind open incidents; \`--now\` executes the jobs.
- \`pulse deploy\`: deploys changed files and directories, reports the versions in effect.
- \`pulse status\`: grouped incidents with root cause, overdue jobs, external task workers.
- \`pulse plan-migration\`: writes a migration plan between two versions as a file; Pulse for
  VS Code edits it in diagrams.

\`\`\`sh
pulse deploy bpmn --start --business-key B-1 --var amount=250
pulse inspect --business-key B-1
pulse advance --business-key B-1 --var approved=true --wait
pulse retry --business-key B-1 --now
pulse wait --business-key B-1 --until ended
pulse status
\`\`\`

Use \`pulse wait\` or \`--wait\` (advance, retry, deploy) instead of \`sleep\`; it fails on incidents
with exit code 9, which still prints the view. Options and rules: \`pulse guide workflow\`.

## Invocation conventions

- Path parameters are positional arguments in path order; query parameters and body properties are
  kebab-case flags (\`businessKey\` → \`--business-key\`); global options work after the command.
- Variables: \`--var name=value\`, repeatable and auto typed; force a type with \`name:Type=value\`,
  e.g. \`--var zip:String=01234\`.
- \`--body <json>\`, \`--body @file.json\` or \`--body -\` (stdin) is the base JSON body for nested
  structures; flags are merged on top, and the body is validated against the API schema.
- List commands with \`--max-results\` also take \`--all\` to fetch every page.
- Booleans, arrays, dates, variable types, files and the global options: \`pulse guide input\`.

## Output

- stdout carries exactly the engine response (workflow commands: their view): JSON, compact when
  piped, indented on a terminal or with \`--pretty\`, always ending with a newline.
- \`--fields id,name,variables.amount\` keeps only these properties; \`-o table\` prints a table.
- No content (HTTP 204): stdout stays empty, stderr gets \`Done: <METHOD> <path> → 204 No Content\`.
- XML, text and binary responses, \`--out-file\`, \`--dry-run\` and \`--verbose\`: \`pulse guide output\`.

## Errors and exit codes

Errors are one JSON line on stderr, its last line (\`-o table\` prints readable text instead):

\`\`\`text
{"error":{"code":"NOT_FOUND","exitCode":5,"message":"HTTP 404 Not Found: ...","status":404,"engineType":"InvalidRequestException","hint":"...","request":{"method":"GET","url":"..."}}}
\`\`\`

| exit | meaning                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------ |
| 0    | success                                                                                                |
| 1    | internal error                                                                                         |
| 2    | usage error, invalid body (\`VALIDATION\`), \`READ_ONLY\`, \`CONFIRMATION_REQUIRED\`                         |
| 3    | configuration error, also an HTTP redirect (\`HTTP_REDIRECT\`, see below) and \`DIALECT_NOT_SERVED\`       |
| 4    | auth failed: 401, 403, \`LOGIN_REQUIRED\` (a person must log in), \`LOGIN_FAILED\`, \`TOKEN_EXPIRED\`        |
| 5    | not found (404)                                                                                        |
| 6    | other 4xx: the engine rejected the request, read \`engineMessage\`                                       |
| 7    | engine error (5xx), also the token endpoint's 5xx                                                      |
| 8    | network error or timeout, also \`RETRY_LATER\`: the token endpoint's 429, 408 or 425                     |
| 9    | expected state not reached: \`WAIT_TIMEOUT\`, \`INCIDENT\`, \`INSTANCE_ENDED\`, \`JOB_FAILED\`, \`CHECK_FAILED\` |

Read \`hint\` first: it names the fix (\`pulse describe ...\`, \`--yes\`, \`--no-validate\`, the accepted
date forms, ...); for unknown names it starts with "Did you mean ...?". A redirect is never
followed: it is \`HTTP_REDIRECT\` (exit 3), fix \`--url\` (\`https\`, a login page). A command on an
engine of an API it does not run on is \`DIALECT_NOT_SERVED\` (exit 3), and nothing was sent: choose
another profile. On a Camunda 8 cluster only \`ping\`, \`status\`, \`inspect\`, \`wait\` (no \`idle\`, no
\`task\`), \`commands\`, \`describe\`, \`guide\`, \`help\`, \`config\` and \`auth\` (\`auth login\` too) run; what a
cluster cannot tell prints as \`null\`, and \`status --fail-on\` fails (exit 9) where it lists no
process. Camunda 7 engines report many rule violations as HTTP 500 (exit 7), e.g. a task already
claimed: read \`engineMessage\`, fix the cause, never just retry. On exit 4: \`pulse guide auth\`.

\`mayHaveApplied: true\` in an error: a write went out, and no answer of the engine says what became
of it (a timeout, a broken connection, a gateway's 502 or 504). Read the state first, e.g. with
\`pulse inspect\`, and never repeat the command blindly.

## Safety

- \`--dry-run\` prints the request (\`method\`, \`url\`, \`headers\`, \`body\`, \`curl\`) without sending it.
  Use it before writes you are unsure about; it works in read-only mode too.
- Commands with effect \`delete\` or \`bulk\` (batches, query based updates, all versions of a key,
  \`pulse retry --process-definition-key\` alone) refuse to run without \`--yes\` (exit 2,
  \`CONFIRMATION_REQUIRED\`). Add \`--yes\` only when the user asked for exactly that change.
- \`--read-only\`, \`PULSE_CLI_READ_ONLY=1\` or a profile created with \`--read-only\` refuse every
  command whose effect is not \`read\` (exit 2, \`READ_ONLY\`). Use read-only profiles for production;
  a profile guards only the commands that use it, and a URL without \`--profile\` uses none.
- The log of writes (\`pulse guide config\`) keeps each write sent and its outcome. After a run that
  broke off, a \`sent\` without an outcome is a write that may have been applied.

## Topics

\`pulse guide <topic>\` prints the details of a topic; \`pulse guide --list\` lists the topics:

${TOPIC_INDEX}

\`\`\`sh
pulse guide --list
pulse guide recipes
\`\`\`

An older pulse-cli without topics answers "Too many arguments for 'guide'": run
\`npx -y @miragon/pulse-cli@latest guide <topic>\` instead, or ask the user to update it.
`
