/**
 * `engine_get_process_instance_variables` on a Camunda 8 cluster (#841 M3), the server's tool over
 * the kit's world as a cluster's runtime, its instances by the keys a cluster gives them: an
 * instance's own variables with Camunda 7's keys but `valueInfo`, `type` null and each value
 * parsed from its JSON, an ended instance's too; one by its name alone and whole; a listed value
 * cut past 2,000 characters as Camunda 7's answer cuts, the cluster's preview marked, a string in
 * it its own characters, an integer beyond 2^53 its digits; an unknown instance and an unknown
 * name refused with words that lead to a call that
 * answers, an id the cluster gives no instance before anything is read, a failed read the
 * contract's failure.
 */

import { describe, expect, it, vi } from "vitest"
import {
  InstanceId,
  type ProcessRuntime,
  RuntimeError,
  type Variable,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "./cluster-incidents.test-support.js"
import { ENGINE_GET_PROCESS_INSTANCE_VARIABLES } from "../tool-names.js"
import { clusterServer } from "../tools/test-support/cluster-server.js"

const AS_EXPORTED =
  "A cluster answers as exported: an instance started a moment ago may be found on a later call."

/** The world's instances by the keys a cluster would give them. */
const KEYS: Readonly<Record<string, string>> = {
  "2251799813685401": "fake-ORD-1001",
  "2251799813685402": "fake-ORD-1002",
  "2251799813685403": "fake-ORD-1003",
}
const [ORD_1001, ORD_1002, ORD_1003] = Object.keys(KEYS)

/** The variables as the model reads them, or the tool error's text. */
type Answered = Record<string, unknown> & { readonly error?: string }

/** The server over the kit's world, its instances by key, patched by `patch`. */
function serverOver(patch: Partial<ProcessRuntime> = {}) {
  const world = worldRuntime()
  const getInstanceVariables = vi.fn((id: InstanceId, name?: string) =>
    world.getInstanceVariables(InstanceId(KEYS[id] ?? id), name),
  )
  const built = vi.fn(() => worldRuntime({ getInstanceVariables, ...patch }))
  const { result } = clusterServer(built)
  const read = async (args: Record<string, unknown>): Promise<Answered> => {
    const answer = await result(ENGINE_GET_PROCESS_INSTANCE_VARIABLES, args)
    const text = answer.content.map((part) => part.text).join("")
    return answer.isError === true ? { error: text } : (JSON.parse(text) as Answered)
  }
  return { read, built, getInstanceVariables }
}

/** A variable of the instance's scope whose stored JSON is `valueJson`. */
const stored = (name: string, valueJson: string, truncated = false): Variable => ({
  name,
  scope: { kind: "instance" },
  valueJson,
  truncated,
})

const LONG = "n".repeat(2_500)

describe("engine_get_process_instance_variables on a cluster: what it reads", () => {
  it("lists an instance's own variables by name, Camunda 7's keys but valueInfo with no type, each value parsed from its JSON", async () => {
    const { read, getInstanceVariables } = serverOver()
    const answer = await read({ processInstanceId: ORD_1002 })
    expect(answer).toEqual({
      amount: { type: null, value: 42 },
      dueAt: { type: null, value: "2026-03-15T10:00:00.000Z" },
      giftNote: { type: null, value: null },
      route: { type: null, value: "charge" },
    })
    expect(Object.keys(answer)).toEqual(["amount", "dueAt", "giftNote", "route"])
    expect(getInstanceVariables.mock.calls).toEqual([[ORD_1002, undefined]])
  })

  it("lists ORD-1001's own, never the variable local to its review, and the ended ORD-1003's too", async () => {
    const { read } = serverOver()
    expect(await read({ processInstanceId: ORD_1001 })).toEqual({
      route: { type: null, value: "review" },
    })
    expect(await read({ processInstanceId: ORD_1003 })).toEqual({
      route: { type: null, value: "express" },
    })
  })

  it("reads one by its name alone and whole, a value past 2,000 characters too", async () => {
    const getInstanceVariables = vi.fn(() =>
      Promise.resolve([stored("note", JSON.stringify(LONG))]),
    )
    const { read } = serverOver({ getInstanceVariables })
    expect(await read({ processInstanceId: ORD_1002, variableName: "note" })).toEqual({
      note: { type: null, value: LONG },
    })
    expect(getInstanceVariables.mock.calls).toEqual([[ORD_1002, "note"]])
  })

  it("cuts a listed value past 2,000 characters as Camunda 7's answer does, marks the cluster's preview and keeps an integer's digits", async () => {
    const order = JSON.stringify({ lines: LONG })
    const getInstanceVariables = () =>
      Promise.resolve([
        stored("note", JSON.stringify(LONG)),
        stored("order", order),
        stored("preview", '["order-line-0","order-line-1",', true),
        stored("big", "9223372036854775807"),
        stored("text", "no JSON"),
      ])
    const { read } = serverOver({ getInstanceVariables })
    expect(await read({ processInstanceId: ORD_1002 })).toEqual({
      big: { type: null, value: "9223372036854775807", valueJson: "9223372036854775807" },
      note: { type: null, value: LONG.slice(0, 2_000), truncated: true, valueLength: 2_500 },
      order: {
        type: null,
        value: order.slice(0, 2_000),
        truncated: true,
        valueLength: order.length,
      },
      preview: { type: null, value: '["order-line-0","order-line-1",', truncated: true },
      text: { type: null, value: "no JSON" },
    })
  })

  it("reads a string the cluster cut to its preview as its own characters, up to its last whole escape", async () => {
    const getInstanceVariables = () =>
      Promise.resolve([
        stored("note", `"${LONG}`, true),
        stored("quote", '"line one\\nsaid \\"yes\\" \\u00e9\\u00', true),
        stored("slash", '"a\\', true),
      ])
    const { read } = serverOver({ getInstanceVariables })
    expect(await read({ processInstanceId: ORD_1002 })).toEqual({
      note: { type: null, value: LONG.slice(0, 2_000), truncated: true },
      quote: { type: null, value: 'line one\nsaid "yes" é', truncated: true },
      slash: { type: null, value: "a", truncated: true },
    })
  })
})

describe("engine_get_process_instance_variables on a cluster: what it refuses", () => {
  it("refuses a name the instance's scope lacks with the words that list them all", async () => {
    const { read } = serverOver()
    expect(await read({ processInstanceId: ORD_1001, variableName: "reviewNote" })).toEqual({
      error: 'No variable named "reviewNote"; omit variableName to list them all.',
    })
  })

  it("refuses an instance the cluster does not know, by a name too, naming where one is found", async () => {
    const { read } = serverOver()
    const error =
      "[NOT_FOUND] Process instance 2251799813699999 does not exist, neither running nor ended " +
      `(engine c8). ${AS_EXPORTED} engine_get_screen with screen find takes its business key.`
    expect(await read({ processInstanceId: "2251799813699999" })).toEqual({ error })
    expect(await read({ processInstanceId: "2251799813699999", variableName: "route" })).toEqual({
      error,
    })
  })

  it("refuses an id the cluster gives no instance, before anything is read", async () => {
    const { read, built } = serverOver()
    for (const id of ["f81d4fae-7dec-11d0-a765-00a0c91e6bf6", "order:3:1f2", "ORD-1001"]) {
      expect(await read({ processInstanceId: id })).toEqual({
        error: `[INVALID_SELECTION] processInstanceId "${id}" is no instance on engine "c8": it takes the instance's numeric processInstanceKey.`,
      })
    }
    expect(built).not.toHaveBeenCalled()
  })

  it("fails with the contract's failure where the read fails", async () => {
    const getInstanceVariables = () =>
      Promise.reject(new RuntimeError("unreachable", "The cluster does not answer."))
    const { read } = serverOver({ getInstanceVariables })
    expect(await read({ processInstanceId: ORD_1002 })).toEqual({
      error: "[unreachable] The cluster does not answer.",
    })
  })
})
