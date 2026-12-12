import type { Client, JsonSchemaType, Tool } from "@modelcontextprotocol/client"
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/client/validators/ajv"
import { expect } from "vitest"

/**
 * The replay harness of the operator tasks (#343): an operator's question as the tool calls a model
 * would make to answer it, replayed over MCP against the real boot (`createApp`), with no model.
 * Each step names its tool and arguments, which must be on the server's real tools/list and pass
 * the tool's input schema as tools/list hands it out, before the call; the call's answer must hold
 * the facts the step names, and what a step keeps (an id, a count) the steps after it read. The
 * engines behind the server are worlds that answer every read as asked or say what they could not
 * (`World.problems`): a read they lack, a filter they would ignore, an answer of 400 or more. A
 * replay ends at its first failing step and returns it (`StepFailure`); score.ts holds the outcome
 * to the task's line in score.json.
 */

/** A tool's arguments, as the model sends them. */
export type Args = Readonly<Record<string, unknown>>

/** What the steps before kept, by the names they gave it. */
export type Kept = Readonly<Record<string, unknown>>

/**
 * One request an engine took while a step ran: its operation, a Camunda 7 engine's query and body,
 * a cluster's filter fields and orders its search asked by (`filter.elementId`), and a cluster's
 * write its body and the key its path names (`key`), the object it went to.
 */
export interface Sent {
  readonly engine: string
  readonly operation: string
  readonly query?: Readonly<Record<string, string>>
  readonly body?: Readonly<Record<string, unknown>>
  readonly asked?: readonly string[]
  readonly key?: string
}

/** A step's answer as the model reads it, and what reached the engines on the way. */
export interface Answer {
  readonly text: string
  /** The text parsed, where it is JSON. */
  readonly json: unknown
  readonly sent: readonly Sent[]
}

export interface Step {
  readonly tool: string
  readonly args: Args | ((kept: Kept) => Args)
  /** A refusal the step expects (a text its answer holds) instead of an answer. */
  readonly refused?: string
  /** The facts its answer holds, as expectations; what it returns the steps after it keep. */
  readonly answers: (answer: Answer, kept: Kept) => Kept | void
}

export interface OperatorTask {
  /** `<dialect>/<name>`, its line in score.json. */
  readonly id: string
  /** The operator's question. */
  readonly asks: string
  /** The toolset of the server it runs on; the read-only floor by default. */
  readonly toolset?: "operations" | "admin"
  /** The slice of #841 that serves its tool on a cluster. */
  readonly slot?: string
  readonly steps: readonly Step[]
}

/** The engines behind the server, as one step sees them. */
export interface World {
  /** Forgets every request so far. */
  forget(): void
  sent(): readonly Sent[]
  /** What the engines could not answer as asked since `forget`. */
  problems(): readonly string[]
}

/** A tool as tools/list hands it out. */
export type ListedTool = Pick<Tool, "name" | "inputSchema">

export interface Replay {
  readonly client: Client
  readonly tools: readonly ListedTool[]
  readonly world: World
}

/** The step a replay failed at (from 1) and why. */
export class StepFailure extends Error {
  constructor(
    readonly step: number,
    message: string,
  ) {
    super(message)
  }
}

const schemas = new AjvJsonSchemaValidator()

/** Why `tool` would refuse `args` before any call, or undefined when it takes them. */
export function refusalOf(tools: readonly ListedTool[], tool: string, args: Args) {
  const listed = tools.find(({ name }) => name === tool)
  if (listed === undefined) return `${tool} is not on this server's tools/list`
  const known = Object.keys({ ...listed.inputSchema.properties })
  const unknown = Object.keys(args).filter((key) => !known.includes(key))
  if (unknown.length > 0) return `${tool} takes no ${unknown.join(", ")}`
  const checked = schemas.getValidator(listed.inputSchema as JsonSchemaType)(args)
  return checked.valid ? undefined : `${tool} refuses its arguments: ${checked.errorMessage}`
}

/** What the model reads of a result: its text contents, which every engine tool answers in. */
const textOf = (result: unknown) =>
  (result as { content: Array<{ text: string }> }).content.map(({ text }) => text).join("")

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Why a call's outcome is not the one the step expects, or undefined. */
function outcomeFault(step: Step, isError: boolean, text: string) {
  if (step.refused === undefined) return isError ? `answered an error: ${text}` : undefined
  return isError && text.includes(step.refused)
    ? undefined
    : `expected the refusal "${step.refused}", read: ${text}`
}

async function replayStep({ client, tools, world }: Replay, step: Step, kept: Kept) {
  const args = typeof step.args === "function" ? step.args(kept) : step.args
  const refusal = refusalOf(tools, step.tool, args)
  if (refusal !== undefined) throw new Error(refusal)
  world.forget()
  const result = await client.callTool({ name: step.tool, arguments: { ...args } })
  const text = textOf(result)
  const problems = world.problems()
  if (problems.length > 0) throw new Error(`the engines could not answer: ${problems.join("; ")}`)
  const fault = outcomeFault(step, result.isError === true, text)
  if (fault !== undefined) throw new Error(fault)
  return { ...kept, ...step.answers({ text, json: parsed(text), sent: world.sent() }, kept) }
}

/** A plan as a destructive or bulk write answers it first (W7 (c) of #842). */
interface PlanAnswer {
  readonly status: string
  readonly plan: { readonly requests: readonly { method: string; path: string }[] }
  readonly planToken: string
}

/**
 * A destructive or bulk write's two calls, as a model makes them: the plan, which must send
 * nothing and name `requests` (`METHOD /path`, its engine's paths), then the same arguments with
 * the plan's token, which `step` answers as the write.
 */
export function onItsPlan(step: Step, requests: readonly string[]): [Step, Step] {
  const argsOf = (kept: Kept) => (typeof step.args === "function" ? step.args(kept) : step.args)
  const plan: Step = {
    tool: step.tool,
    args: step.args,
    answers: ({ json, sent }) => {
      const answer = json as PlanAnswer
      expect(sent).toEqual([])
      expect(answer.status).toBe("planned")
      expect(answer.plan.requests.map(({ method, path }) => `${method} ${path}`)).toEqual(requests)
      return { planToken: answer.planToken }
    },
  }
  return [plan, { ...step, args: (kept) => ({ ...argsOf(kept), planToken: kept.planToken }) }]
}

/** Replays `task`'s steps in order: the first that fails, or undefined when every step held. */
export async function replay(task: OperatorTask, on: Replay): Promise<StepFailure | undefined> {
  let kept: Kept = {}
  for (const [index, step] of task.steps.entries()) {
    try {
      kept = await replayStep(on, step, kept)
    } catch (error) {
      // A step throws an Error of its own or an expectation's AssertionError, both with a message.
      const why = (error as Error).message
      return new StepFailure(index + 1, `step ${index + 1} (${step.tool}): ${why}`)
    }
  }
  return undefined
}
