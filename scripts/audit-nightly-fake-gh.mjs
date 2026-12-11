#!/usr/bin/env node
// @ts-check
/**
 * A stand-in for the GitHub CLI, for the tests of the nightly audit's issue
 * (scripts/audit-nightly.issue.test.mjs, scripts/check-github-config.audit.test.mjs): it answers
 * exactly the calls scripts/audit-nightly.mjs makes, over a repository kept in a JSON file
 * (`FAKE_GH_STATE`), logs each call with its standard input there, and fails on any other (gh's
 * `issue list`, which searches, among them), so no real issue is ever touched. Like gh, it
 * refuses an issue whose label does not exist and a label that exists already without --force,
 * and its REST list of open issues prints one line of JSON per issue, as `--jq` does;
 * `FAKE_GH_FAIL` makes every write fail.
 * `installFakeGh` puts it first on a PATH as `gh`.
 */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

/**
 * @typedef {object} FakeIssue
 * @property {number} number
 * @property {string} title
 * @property {string} body
 * @property {string[]} labels
 * @property {"open" | "closed"} state
 * @property {string[]} comments
 */
/**
 * @typedef {object} FakeRepo
 * @property {FakeIssue[]} issues
 * @property {string[]} labels
 * @property {{ args: string[], input: string }[]} calls
 */

/** A repository without issues or labels. @returns {FakeRepo} */
export const emptyRepo = () => ({ issues: [], labels: [], calls: [] })

/**
 * Writes `repo` and a `gh` that answers over it into `dir`; returns the env to run under: the
 * fake first on PATH, a home and gh config of its own, no token.
 * @param {string} dir
 * @param {FakeRepo} repo
 */
export function installFakeGh(dir, repo) {
  const bin = path.join(dir, "bin")
  mkdirSync(bin, { recursive: true })
  const state = path.join(dir, "repo.json")
  writeFileSync(state, JSON.stringify(repo))
  const script = fileURLToPath(import.meta.url)
  writeFileSync(path.join(bin, "gh"), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`)
  chmodSync(path.join(bin, "gh"), 0o755)
  return {
    PATH: `${bin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}/usr/bin:/bin`,
    HOME: dir,
    GH_CONFIG_DIR: path.join(dir, "gh-config"),
    FAKE_GH_STATE: state,
  }
}

/** The repository as the fake left it. @param {string} dir @returns {FakeRepo} */
export const readFakeRepo = (dir) => JSON.parse(readFileSync(path.join(dir, "repo.json"), "utf8"))

/** The value after `name` in `args`. @param {string[]} args @param {string} name */
const flag = (args, name) => {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

/** @param {FakeRepo} repo @param {string | undefined} number */
const issueOf = (repo, number) => {
  const found = repo.issues.find((issue) => String(issue.number) === number)
  if (found === undefined) throw new Error(`no issue ${number}`)
  return found
}

/** The REST list of a repository's open issues under a label, as the script asks for it. */
const OPEN_ISSUES = /^repos\/\{owner\}\/\{repo\}\/issues\?(?<query>.*)$/

/** Each call gh takes, by its first two words: what it prints. */
const HANDLERS = {
  /** @param {FakeRepo} repo @param {string[]} args */
  "api --paginate": (repo, args) => {
    const query = new URLSearchParams(OPEN_ISSUES.exec(args.at(-1) ?? "")?.groups?.query)
    if (query.get("state") !== "open" || !query.has("labels") || !args.includes("--jq")) {
      throw new Error(`unknown endpoint: ${args.join(" ")}`)
    }
    const label = query.get("labels") ?? ""
    return repo.issues
      .filter((issue) => issue.state === "open" && issue.labels.includes(label))
      .map(({ number, body }) => `${JSON.stringify({ number, body })}\n`)
      .join("")
  },
  /** @param {FakeRepo} repo @param {string[]} args */
  "label create": (repo, args) => {
    const name = args[2] ?? ""
    if (repo.labels.includes(name) && !args.includes("--force")) {
      throw new Error(`label with name "${name}" already exists; use \`--force\` to update`)
    }
    repo.labels = [...new Set([...repo.labels, name])]
    return ""
  },
  /** @param {FakeRepo} repo @param {string[]} args @param {string} input */
  "issue create": (repo, args, input) => {
    const label = flag(args, "--label") ?? ""
    if (!repo.labels.includes(label)) throw new Error(`could not add label: '${label}' not found`)
    const number = Math.max(0, ...repo.issues.map((issue) => issue.number)) + 1
    const title = flag(args, "--title") ?? ""
    repo.issues.push({ number, title, body: input, labels: [label], state: "open", comments: [] })
    return `https://github.com/acme/repo/issues/${number}\n`
  },
  /** @param {FakeRepo} repo @param {string[]} args @param {string} input */
  "issue edit": (repo, args, input) => {
    Object.assign(issueOf(repo, args[2]), { title: flag(args, "--title"), body: input })
    return ""
  },
  /** @param {FakeRepo} repo @param {string[]} args @param {string} input */
  "issue comment": (repo, args, input) => {
    issueOf(repo, args[2]).comments.push(input)
    return ""
  },
  /** @param {FakeRepo} repo @param {string[]} args */
  "issue close": (repo, args) => {
    const issue = issueOf(repo, args[2])
    issue.state = "closed"
    issue.comments.push(flag(args, "--comment") ?? "")
    return ""
  },
}

/** Runs one call over the state file; exits 1 like gh on a refusal. @param {string[]} args */
function main(args) {
  const state = String(process.env.FAKE_GH_STATE)
  /** @type {FakeRepo} */
  const repo = JSON.parse(readFileSync(state, "utf8"))
  const input = args.includes("-") ? readFileSync(0, "utf8") : ""
  repo.calls.push({ args, input })
  const command = /** @type {keyof typeof HANDLERS} */ (args.slice(0, 2).join(" "))
  try {
    if (!Object.hasOwn(HANDLERS, command)) throw new Error(`unknown command: ${args.join(" ")}`)
    if (process.env.FAKE_GH_FAIL && command !== "api --paginate") throw new Error("HTTP 502")
    process.stdout.write(HANDLERS[command](repo, args, input))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
  writeFileSync(state, JSON.stringify(repo))
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) main(process.argv.slice(2))
