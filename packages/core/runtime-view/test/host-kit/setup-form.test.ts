import { describe, expect, test } from "vitest"
import type { EngineSetup, SetupField } from "../../src/host-kit/connections/engine-setup.js"
import { SetupFields } from "../../src/host-kit/connections/setup-fields.js"
import { SetupForm } from "../../src/host-kit/connections/setup-form.js"

const ADDRESS: SetupField = { key: "address", title: "Address", prompt: "Where?" }
const NOTE: SetupField = { key: "note", title: "Note", prompt: "Anything?", optional: true }
const KIND: SetupField = {
  key: "kind",
  title: "Kind",
  prompt: "Which?",
  choices: [
    { value: "open", label: "Open", detail: "No login." },
    { value: "closed", label: "Closed", detail: "A login." },
  ],
}
const SECRET: SetupField = {
  key: "secret",
  title: "Secret",
  prompt: "The secret.",
  secret: true,
  when: (values) => values.kind === "closed",
  problem: SetupFields.notBlank("the secret"),
}
const NAME = SetupFields.name(() => "probe", new Set(["taken"]))
const SETUP: EngineSetup = {
  title: "Probe",
  fields: [ADDRESS, NOTE, KIND, SECRET, NAME],
  profileOf: () => ({}),
  loginOf: () => undefined,
}
const form = new SetupForm(SETUP)

describe("a setup's form", () => {
  test("shows a field only while its condition holds, and counts the steps it shows", () => {
    expect(form.visible({}).map((field) => field.key)).toEqual(["address", "note", "kind", "name"])
    expect(form.stepTitle(KIND, {})).toBe("Probe: Kind (3/4)")
    expect(form.stepTitle(SECRET, { kind: "closed" })).toBe("Probe: Secret (4/5)")
    expect(form.reviewTitle()).toBe("Probe: check the details")
  })

  test("asks next the first field it shows that has no value, an empty one counting as given", () => {
    expect(form.next({})).toBe(ADDRESS)
    expect(form.next({ address: "a", note: "" })).toBe(KIND)
    expect(form.next({ address: "a", note: "", kind: "closed" })).toBe(SECRET)
    expect(form.next({ address: "a", note: "", kind: "open", name: "n" })).toBeUndefined()
  })

  test("starts a field from its value, else from its suggestion, else empty", () => {
    expect(form.initialOf(ADDRESS, { address: "given" })).toBe("given")
    expect(form.initialOf(ADDRESS, {})).toBe("")
    expect(form.initialOf(NAME, {})).toBe("probe")
  })

  test("trims what a field takes, but never a secret", () => {
    expect(SetupForm.answerOf(ADDRESS, "  a  ")).toBe("a")
    expect(SetupForm.answerOf(SECRET, " s ")).toBe(" s ")
  })

  test("refuses an empty required field, takes an empty optional one, and asks each field's rule", () => {
    expect(form.problemOf(ADDRESS, "  ", {})).toBe("Enter a value.")
    expect(form.problemOf(ADDRESS, "a", {})).toBeUndefined()
    expect(form.problemOf(NOTE, "", {})).toBeUndefined()
    expect(form.problemOf(SECRET, "", {})).toBe("Enter the secret.")
    expect(form.problemOf(SECRET, " ", {})).toBe("Enter the secret.")
  })

  test("lists what it shows for review: a choice by its label, nothing as none, a secret hidden", () => {
    const rows = form.review({ address: "a", note: "", kind: "closed", secret: "s", name: "n" })

    expect(rows.map((row) => [row.field.title, row.shown])).toEqual([
      ["Address", "a"],
      ["Note", "none"],
      ["Kind", "Closed"],
      ["Secret", "hidden"],
      ["Name", "n"],
    ])
    expect(form.review({ kind: "open" }).map((row) => row.shown)).toEqual([
      "none",
      "none",
      "Open",
      "none",
    ])
  })

  test("keeps a secret only when it shows a secret field", () => {
    expect(form.keepsASecret({ kind: "closed" })).toBe(true)
    expect(form.keepsASecret({ kind: "open", secret: "left from before" })).toBe(false)
  })
})

describe("the fields every setup shares", () => {
  test("read a value the setup holds, and nothing a prototype answers to", () => {
    expect(SetupFields.valueOf({ a: "b" }, "a")).toBe("b")
    expect(SetupFields.valueOf({}, "toString")).toBe("")
    expect(SetupFields.nameOf({ name: "shop" })).toBe("shop")
  })

  test("keep test or production for the user settings, and nothing for no setting", () => {
    expect(SetupFields.environmentOf({ environment: "test" })).toBe("test")
    expect(SetupFields.environmentOf({ environment: "production" })).toBe("production")
    expect(SetupFields.environmentOf({ environment: "" })).toBeUndefined()
    expect(SetupFields.environmentOf({})).toBeUndefined()
    expect(SetupFields.environment().choices?.map((choice) => choice.label)).toEqual([
      "Test",
      "Production",
      "No setting",
    ])
  })
})
