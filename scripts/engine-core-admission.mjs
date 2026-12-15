// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import ts from "typescript"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * What engine-core's admission rule reads (#694, F30): the names the main entry exports, the
 * members of `ProcessRuntime`, the rows of the README's table ("## The admission rule"), the law
 * names of each set of the kit, the members of each dialect's runtime, and which sets each
 * dialect's suites register (`HARNESSES`, each call of a register method of `REGISTERS` with the
 * whole set: the read, tenant and job sets, each write port's set of its own,
 * `registerIncidentRetryLaws` to `registerInstanceMigrationLaws`, the set a migration and the bulk
 * port hold together, `registerMigrationStopLaws`, or those of `ProcessCommands` through
 * `registerCommandLaws`, #842 S2, the cancel of one instance's only through
 * `registerInstanceCancellationLaws`, #842 S8; a method `REGISTERS` does not name itself,
 * `toString` among them, registers nothing).
 * scripts/engine-core-admission.test.mjs holds the repository to the rule, and
 * scripts/engine-core-admission.planted.test.mjs proves the reading over planted suites.
 */

export const CORE = "packages/connectors/engine/engine-core"
const README = `${CORE}/README.md`

/** Each dialect's conformance suites, the only files outside engine-core's tests that run the kit. */
export const HARNESSES = {
  c7: [
    "packages/connectors/c7/c7-adapter/test/c7-conformance.engine.test.ts",
    "packages/connectors/c7/c7-adapter/test/c7-history-audit.engine.test.ts",
    "packages/connectors/c7/c7-adapter/test/c7-own-variables.engine.test.ts",
    "packages/connectors/c7/c7-adapter/test/c7-tenants.engine.test.ts",
    "packages/connectors/c7/c7-adapter/test/c7-variables-cut.engine.test.ts",
    "packages/connectors/engine/engine-connector/src/lib/core-adapter/c7-runtime.engine.test.ts",
  ],
  c8: [
    "packages/connectors/c8/c8-adapter/test/c8-conformance.engine.test.ts",
    "packages/connectors/c8/c8-adapter/test/support/person-checks.ts",
    "packages/connectors/engine/engine-connector/src/lib/core-adapter/c8-runtime.engine.test.ts",
  ],
}

/** Each dialect's runtime, whose members say which optional pair it answers. */
const RUNTIMES = {
  c7: { file: "packages/connectors/c7/c7-core/src/runtime/c7-runtime.ts", name: "C7Runtime" },
  c8: { file: "packages/connectors/c8/c8-core/src/c8-runtime.ts", name: "C8Runtime" },
}

const COMMANDS = `${CORE}/src/testing/conformance/command-harness.ts`

/** The kit's law sets, a write port's each of its own: the object of each set's law names. */
const LAW_SETS = {
  read: { file: `${CORE}/src/testing/conformance/conformance-case.ts`, names: "CASE" },
  incidentRetries: { file: COMMANDS, names: "INCIDENT_RETRY_CASE" },
  variableChanges: { file: COMMANDS, names: "VARIABLE_CHANGE_CASE" },
  instanceCancellations: { file: COMMANDS, names: "INSTANCE_CANCELLATION_CASE" },
  tokenMoves: { file: COMMANDS, names: "TOKEN_MOVE_CASE" },
  bulkCancellations: { file: COMMANDS, names: "BULK_CANCELLATION_CASE" },
  instanceMigrations: { file: COMMANDS, names: "INSTANCE_MIGRATION_CASE" },
  migrationStops: { file: COMMANDS, names: "MIGRATION_STOP_CASE" },
  tenant: { file: `${CORE}/src/testing/conformance/tenant-harness.ts`, names: "TENANT_CASE" },
  job: { file: `${CORE}/src/testing/conformance/job-harness.ts`, names: "JOB_CASE" },
}
const WRITE_PORTS = [
  "incidentRetries",
  "variableChanges",
  "tokenMoves",
  "bulkCancellations",
  "instanceMigrations",
]
/**
 * The sets of `ProcessCommands`, which `registerCommandLaws` registers: each port's, then the one a
 * migration and the bulk port hold together.
 */
export const COMMAND_SETS = [...WRITE_PORTS, "migrationStops"]
/** The write sets: those of `ProcessCommands`, and the cancel of one instance's, a port beside it. */
export const WRITE_SETS = [...COMMAND_SETS, "instanceCancellations"]
/** The calls that register sets whole, each with the sets it registers. */
const REGISTERS = {
  registerRuntimeLaws: ["read"],
  registerCommandLaws: COMMAND_SETS,
  registerIncidentRetryLaws: ["incidentRetries"],
  registerVariableChangeLaws: ["variableChanges"],
  registerInstanceCancellationLaws: ["instanceCancellations"],
  registerTokenMoveLaws: ["tokenMoves"],
  registerBulkCancellationLaws: ["bulkCancellations"],
  registerInstanceMigrationLaws: ["instanceMigrations"],
  registerMigrationStopLaws: ["migrationStops"],
  registerTenantLaws: ["tenant"],
  registerJobLaws: ["job"],
}

/** A call of any of them, the mark of a suite that runs the kit. */
export const REGISTERING = new RegExp(`\\.(?:${Object.keys(REGISTERS).join("|")})\\(`)

/** Topics whose laws pass for a runtime without the optional members named, so prove nothing there. */
const OPTIONAL_TOPICS = { "migration:": ["proposeMigration", "checkMigration"] }

/** @param {string} file */
function sourceOf(file) {
  const text = readFileSync(path.join(REPO_ROOT, file), "utf8")
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

/**
 * Every name the module `file` exports, its types included, as a program of the package's own
 * compiler options resolves it: a named re-export, `export *` of a module, and a declaration
 * exported in place (`export const`, `export function`).
 */
function exportedNames(file) {
  const dir = path.join(REPO_ROOT, CORE)
  const { config } = ts.readConfigFile(path.join(dir, "tsconfig.json"), ts.sys.readFile)
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, dir)
  const entry = path.join(REPO_ROOT, file)
  const program = ts.createProgram([entry], { ...options, noEmit: true })
  const checker = program.getTypeChecker()
  const source = program.getSourceFile(entry)
  const module = source === undefined ? undefined : checker.getSymbolAtLocation(source)
  assert.ok(module, `${file} is no module`)
  return checker.getExportsOfModule(module).map((symbol) => symbol.getName())
}

/**
 * The declaration named `name` in `file` that `is` accepts.
 *
 * @template {ts.InterfaceDeclaration | ts.ClassDeclaration} T
 * @param {string} file
 * @param {string} name
 * @param {(node: ts.Node) => node is T} is
 * @returns {T}
 */
function declarationOf(file, name, is) {
  const found = sourceOf(file)
    .statements.filter(is)
    .find((statement) => statement.name?.text === name)
  assert.ok(found, `${file} declares no ${name}`)
  return found
}

/** The members `ProcessRuntime` declares. */
function runtimeMembers() {
  const port = declarationOf(
    `${CORE}/src/ports/process-runtime.ts`,
    "ProcessRuntime",
    ts.isInterfaceDeclaration,
  )
  return port.members.flatMap((member) =>
    member.name ? [`ProcessRuntime.${member.name.getText()}`] : [],
  )
}

/** The members a dialect's runtime class declares. */
function classMembers({ file, name }) {
  const runtime = declarationOf(file, name, ts.isClassDeclaration)
  return new Set(runtime.members.flatMap((member) => (member.name ? [member.name.getText()] : [])))
}

/** The law names of one set, the string values of its names object. */
function lawNames({ file, names }) {
  const statement = sourceOf(file)
    .statements.filter(ts.isVariableStatement)
    .find((candidate) =>
      candidate.declarationList.declarations.some((decl) => decl.name.getText() === names),
    )
  assert.ok(statement, `${file} declares no ${names}`)
  const [declaration] = statement.declarationList.declarations
  let literal = declaration.initializer
  while (literal && ts.isAsExpression(literal)) literal = literal.expression
  assert.ok(literal && ts.isObjectLiteralExpression(literal), `${names} is no object literal`)
  return literal.properties.map((property) => {
    assert.ok(ts.isPropertyAssignment(property) && ts.isStringLiteralLike(property.initializer))
    return property.initializer.text
  })
}

/** The law sets `text` registers whole: a call of a set's register method with one argument. */
function setsRegisteredIn(file, text) {
  const sets = new Set()
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text
      const registered = Object.hasOwn(REGISTERS, method) ? REGISTERS[method] : []
      if (node.arguments.length === 1) registered.forEach((set) => sets.add(set))
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS))
  return sets
}

/** Each dialect's suites, its files with their text. */
function suiteTexts() {
  return Object.fromEntries(
    Object.entries(HARNESSES).map(([dialect, files]) => [
      dialect,
      files.map((file) => ({ file, text: readFileSync(path.join(REPO_ROOT, file), "utf8") })),
    ]),
  )
}

/** The sets every dialect registers whole in `suites`, each dialect's files with their text. */
export function setsBothRun(suites) {
  const perDialect = Object.values(suites).map(
    (texts) => new Set(texts.flatMap(({ file, text }) => [...setsRegisteredIn(file, text)])),
  )
  return new Set(Object.keys(LAW_SETS).filter((set) => perDialect.every((sets) => sets.has(set))))
}

/** The rows of the README's table: the names of its first cell and the topics of its last. */
function admittedAhead() {
  const text = readFileSync(path.join(REPO_ROOT, README), "utf8")
  const section = text.slice(text.indexOf("## The admission rule"))
  const rows = section
    .slice(0, section.indexOf("\n## ", 1) === -1 ? undefined : section.indexOf("\n## ", 1))
    .split("\n")
    .filter((line) => line.startsWith("| `"))
  const ticked = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1])
  return rows.map((row) => {
    const cells = row.split("|").slice(1, -1)
    return { row, names: ticked(cells[0] ?? ""), topics: ticked(cells.at(-1) ?? "") }
  })
}

/** Why `topics` do not prove a name on both dialects, or undefined when they do. */
export function unproven(topics, laws, bothRun, runtimes) {
  for (const topic of topics) {
    const sets = Object.keys(laws).filter((set) => laws[set].some((law) => law.startsWith(topic)))
    if (sets.length === 0) return `no law of the kit is named ${topic}`
    if (!sets.some((set) => bothRun.has(set))) return `one dialect alone runs the ${topic} laws`
    const pair = OPTIONAL_TOPICS[topic] ?? []
    const lacking = Object.entries(runtimes).filter(([, members]) =>
      pair.some((member) => !members.has(member)),
    )
    if (lacking.length > 0) {
      return `${lacking.map(([dialect]) => dialect).join(", ")} declares no ${pair.join(" or ")}`
    }
  }
  return undefined
}

/** Whether `topics` are all run by both dialects: then a row of the table is admitted. */
export function runByBoth(topics, laws, bothRun, runtimes) {
  return topics.every((topic) => {
    const sets = Object.keys(laws).filter((set) => laws[set].some((law) => law.startsWith(topic)))
    return (
      sets.every((set) => bothRun.has(set)) &&
      unproven([topic], laws, bothRun, runtimes) === undefined
    )
  })
}

/** What the kit holds: each set's law names and each dialect's runtime members. */
export function readKit() {
  return {
    laws: Object.fromEntries(Object.entries(LAW_SETS).map(([set, at]) => [set, lawNames(at)])),
    runtimes: Object.fromEntries(
      Object.entries(RUNTIMES).map(([dialect, runtime]) => [dialect, classMembers(runtime)]),
    ),
  }
}

/** What the rule reads: the exports, the port's members, the table, the laws and the runtimes. */
export function readRule() {
  const exported = exportedNames(`${CORE}/src/index.ts`)
  const members = runtimeMembers()
  const rows = admittedAhead()
  return {
    exported,
    members,
    rows,
    listed: rows.flatMap(({ names }) => names),
    ...readKit(),
    bothRun: setsBothRun(suiteTexts()),
  }
}
