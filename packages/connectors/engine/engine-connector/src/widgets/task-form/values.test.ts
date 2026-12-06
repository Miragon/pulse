import { describe, expect, it } from "vitest"
import { translator, type T } from "../../messages/use-t.js"
import type { TaskFormField, TaskFormSchema } from "../../view-models.js"
import { collectVariables, initialFieldValues, type ManualEntry } from "./values.js"

const t: T = (key, params) => translator("en", key, params)
const de: T = (key, params) => translator("de", key, params)

const field = (name: string, rest: Partial<TaskFormField> = {}): TaskFormField => ({
  name,
  source: "form-data",
  ...rest,
})

const schemaOf = (...fields: TaskFormField[]): TaskFormSchema => ({ taskId: "task-1", fields })

const entry = (name: string, value: string, type = "String"): ManualEntry => ({
  id: `entry-${name}`,
  name,
  value,
  type,
})

describe("collectVariables", () => {
  it("sends the fields and the variables added by hand, each under a name of its own", () => {
    const schema = schemaOf(
      field("amount", { type: "Long" }),
      field("approved", { type: "Boolean" }),
      field("note"),
      field("shown", { readonly: true }),
      field("optional", { type: "Long" }),
    )
    const values = { amount: "42", approved: "true", note: "ok", shown: "kept", optional: "" }
    expect(collectVariables(t, schema, values, [entry(" extra ", "by hand")])).toEqual({
      variables: {
        amount: { value: 42, type: "Long" },
        approved: { value: true, type: "Boolean" },
        note: { value: "ok", type: "String" },
        extra: { value: "by hand", type: "String" },
      },
      errors: null,
    })
  })

  // F111 (#696): a variable added by hand under a field's name replaced the field's entry unsaid.
  it("refuses a variable added by hand under a field's name at its name, and replaces no field", () => {
    const schema = schemaOf(field("note"), field("shown", { readonly: true }))
    const entries = [entry(" note ", "by hand"), entry("shown", "by hand too")]
    expect(collectVariables(t, schema, { note: "typed in the field" }, entries)).toEqual({
      errors: {
        fields: {},
        entries: {
          "entry- note ": {
            name: "The form has a field note already. Rename this variable, or remove it.",
          },
          "entry-shown": {
            name: "The form has a field shown already. Rename this variable, or remove it.",
          },
        },
      },
    })
    expect(collectVariables(de, schema, { note: "" }, entries.slice(0, 1))).toEqual({
      errors: {
        fields: {},
        entries: {
          "entry- note ": {
            name: "Das Formular hat schon ein Feld note. Benenn diese Variable um oder entfern sie.",
          },
        },
      },
    })
  })

  // F111 (#696): an entry without a name or a value was left out without a word.
  it("refuses a variable added by hand without a name, without a value or added twice, never leaves it out", () => {
    const entries = [
      entry("", "no name"),
      entry("empty", ""),
      entry("twice", "a"),
      entry("twice", "b"),
    ]
    entries[3] = { ...entries[3], id: "entry-twice-again" }
    expect(collectVariables(t, schemaOf(), {}, entries)).toEqual({
      errors: {
        fields: {},
        entries: {
          "entry-": { name: "Name this variable, or remove it." },
          "entry-empty": { value: "Enter a value for empty, or remove the variable." },
          "entry-twice-again": {
            name: "You added twice above already. Rename this one, or remove it.",
          },
        },
      },
    })
  })

  it("refuses every entry it cannot take at once, each at its own field", () => {
    const schema = schemaOf(field("reason", { required: true }), field("amount", { type: "Long" }))
    const values = { reason: "", amount: "4.2" }
    expect(collectVariables(t, schema, values, [entry("when", "tomorrow", "Date")])).toEqual({
      errors: {
        fields: {
          reason: "Pick a value for reason before you complete the task.",
          amount: "Invalid value for amount: expected Long. Fix the input, then complete the task.",
        },
        entries: {
          "entry-when": {
            value: "Invalid value for when: expected Date. Fix the input, then complete the task.",
          },
        },
      },
    })
  })

  // #605: the widget wrote no Long beyond 2^53, though the tools take one as its digits.
  it("sends a Long beyond 2^53 as its digits, and refuses one beyond a Long's range in words", () => {
    const schema = schemaOf(field("orderId", { type: "Long" }))
    expect(collectVariables(t, schema, { orderId: "9007199254740993" }, [])).toEqual({
      variables: { orderId: { value: "9007199254740993", type: "Long" } },
      errors: null,
    })
    const beyond = [entry("big", "-9223372036854775809", "Long")]
    expect(collectVariables(de, schema, { orderId: "9223372036854775808" }, beyond)).toEqual({
      errors: {
        fields: {
          orderId:
            "orderId liegt außerhalb des Wertebereichs von Long, -9223372036854775808 bis " +
            "9223372036854775807. Gib eine Zahl aus diesem Bereich ein und schließ die Aufgabe dann ab.",
        },
        entries: {
          "entry-big": {
            value:
              "big liegt außerhalb des Wertebereichs von Long, -9223372036854775808 bis " +
              "9223372036854775807. Gib eine Zahl aus diesem Bereich ein und schließ die Aufgabe " +
              "dann ab.",
          },
        },
      },
    })
  })
})

describe("initialFieldValues", () => {
  it("starts each field at its default value as text, else empty", () => {
    const schema = schemaOf(
      field("count", { defaultValue: 3 }),
      field("data", { defaultValue: { a: 1 } }),
      field("none", { defaultValue: null }),
      field("free"),
    )
    expect(initialFieldValues(schema)).toEqual({ count: "3", data: '{"a":1}', none: "", free: "" })
  })
})
