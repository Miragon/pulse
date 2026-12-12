/**
 * The variables of an instance as its detail reads them, each a row with its value as JSON text,
 * the engine's type and the element whose scope holds it: the runtime's typed variables of every
 * scope (`GET /variable-instance`, values the engine leaves serialized), and the variable map of
 * the inspection, the only variables of an ended instance. A whole number reads as the same JSON on
 * every wire (#919), whatever form the wire read an integer beyond 2^53 in: raw JSON (the C7
 * adapter's), a BigInt (the CLI's) or, of a whole-number type, the string of its digits (the MCP
 * server's SDK wire). Every other value is written by `JSON.stringify`.
 */

import { ValueKinds } from "@miragon/pulse-engine-core"
import { elementOfActivity } from "../multi-instance-body.js"
import type { EnginePort } from "../port.js"
import { compact } from "../util.js"
import { RAW_VARIABLES_QUERY } from "../variables.js"
import { JsonView } from "../json-view.js"

/** A variable of an instance: its value as JSON text, the engine's type, the element it is local to. */
export interface VariableRow {
  readonly name: string
  readonly valueJson: string
  readonly type?: string
  readonly scopeElementId?: string
}

/** The typed variables read at most; a detail with as many says its variables are cut. */
export const VARIABLE_PAGE_SIZE = 500

/** The engine types of a whole number, whose value a wire may hand as the string of its digits. */
const WHOLE_NUMBER_TYPES: ReadonlySet<string> = new Set(["Short", "Integer", "Long"])

/**
 * The JSON text of a value of the engine type `type`; an absent one is null. A BigInt is its
 * digits, and so is a whole-number type's string of digits within a Long's range, which only the
 * server's SDK wire hands; a String of digits stays a JSON string.
 */
function jsonOf(value: unknown, type?: string): string {
  if (typeof value === "bigint") {
    return String(value)
  }
  if (typeof value === "string" && isWholeNumberType(type) && ValueKinds.isWholeNumber(value)) {
    return String(BigInt(value))
  }
  return JSON.stringify(value ?? null)
}

function isWholeNumberType(type: string | undefined): boolean {
  return type !== undefined && WHOLE_NUMBER_TYPES.has(type)
}

/**
 * The element a variable is local to (a multi-instance body's variable to the activity it
 * repeats); none for the process scope (the instance's own id).
 */
function scopeElementOf(activityInstanceId: string, processInstanceId: string): string | undefined {
  if (activityInstanceId === processInstanceId) {
    return undefined
  }
  const [elementId = activityInstanceId] = activityInstanceId.split(":")
  return elementOfActivity(elementId)
}

/** The typed variables of every scope of `instanceId`, the first 500 the engine lists. */
export async function readVariableInstances(
  port: EnginePort,
  instanceId: string,
): Promise<VariableRow[]> {
  const answer = await port.json("getVariableInstances", {
    pathArgs: [],
    query: {
      processInstanceIdIn: instanceId,
      ...RAW_VARIABLES_QUERY,
      maxResults: String(VARIABLE_PAGE_SIZE),
    },
  })
  return JsonView.listOf(answer, "variable instances").map((record) => {
    const type = record.optionalString("type")
    return {
      name: record.requiredString("name"),
      valueJson: jsonOf(record.value("value"), type),
      ...compact({
        type,
        scopeElementId: scopeElementOf(
          record.requiredString("activityInstanceId"),
          record.requiredString("processInstanceId"),
        ),
      }),
    }
  })
}

/** A variable of the inspection's map: a typed value (`{type, value}`) or a plain one. */
function inspectedVariableOf(name: string, value: unknown): VariableRow {
  const typed = JsonView.ifObject(value)
  const type = typed?.value("type")
  if (typed === undefined || typeof type !== "string") {
    return { name, valueJson: jsonOf(value) }
  }
  return {
    name,
    valueJson: jsonOf(typed.value("value"), type),
    ...compact({ type: type === "" ? undefined : type }),
  }
}

/** The variables of the inspection's map, in its order; none without one. */
export function inspectedVariablesOf(
  variables: Readonly<Record<string, unknown>> | undefined,
): VariableRow[] {
  return Object.entries(variables ?? {}).map(([name, value]) => inspectedVariableOf(name, value))
}
