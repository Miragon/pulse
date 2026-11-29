// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { Field } from "./field.js"
import { SegmentedControl } from "./segmented-control.js"

// F111 (#696): a form's choice of a few values (a task form's Boolean or its suggested values) is a
// SegmentedControl, and a Field says its invalid entry at the group: the group is `aria-invalid`
// and its error is read with it (`aria-describedby`), as an Input in a Field is.

afterEach(cleanup)

const OPTIONS = [
  { value: "true", label: "Yes" },
  { value: "false", label: "No" },
]

describe("a SegmentedControl in a Field", () => {
  it("takes the Field's error: aria-invalid and the error read with the group", () => {
    render(
      <Field label="Approved" hint="Boolean · required" error="Pick a value for approved.">
        <SegmentedControl ariaLabel="Approved" options={OPTIONS} value="" onChange={() => {}} />
      </Field>,
    )
    const group = screen.getByRole("radiogroup", { name: "Approved" })
    expect(group.getAttribute("aria-invalid")).toBe("true")
    const said = (group.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
    expect(said).toEqual(["Boolean · required", "Pick a value for approved."])
  })

  it("without an error, the group takes the hint alone and is not invalid", () => {
    render(
      <Field label="Approved" hint="Boolean">
        <SegmentedControl ariaLabel="Approved" options={OPTIONS} value="true" onChange={() => {}} />
      </Field>,
    )
    const group = screen.getByRole("radiogroup", { name: "Approved" })
    expect(group.hasAttribute("aria-invalid")).toBe(false)
    expect(document.getElementById(group.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Boolean",
    )
  })

  it("outside a Field it carries none of them", () => {
    render(
      <SegmentedControl ariaLabel="Scope" options={OPTIONS} value="true" onChange={() => {}} />,
    )
    const group = screen.getByRole("radiogroup", { name: "Scope" })
    expect(group.hasAttribute("aria-invalid")).toBe(false)
    expect(group.hasAttribute("aria-describedby")).toBe(false)
    expect(group.hasAttribute("id")).toBe(false)
  })
})
