// @vitest-environment happy-dom
import { useState } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { NativeSelect } from "./native-select.js"
import { useSelectChoice, type SelectChoiceOptions } from "./use-select-choice.js"

// A select whose choice loads or switches something commits a choice, never every value a key
// passes (F109, #838). A closed select changes its value in the key's own task (Chromium and
// Firefox on Windows and Linux), as these events do here; a pick from the open list arrives in a
// task of its own.

afterEach(cleanup)

function Choice({ leave, commits }: SelectChoiceOptions & { commits: string[] }) {
  const [current, setCurrent] = useState("a")
  const choice = useSelectChoice(
    current,
    (value) => {
      commits.push(value)
      setCurrent(value)
    },
    { leave },
  )
  return (
    <>
      <NativeSelect aria-label="Letter" {...choice}>
        {["a", "b", "c"].map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </NativeSelect>
      <output>{current}</output>
    </>
  )
}

function renderChoice(leave: SelectChoiceOptions["leave"]) {
  const commits: string[] = []
  render(<Choice leave={leave} commits={commits} />)
  const select = screen.getByLabelText<HTMLSelectElement>("Letter")
  return { commits, select, current: () => screen.getByRole("status").textContent }
}

/** A key on the closed select: the browser changes its value in the key's own task. */
function keyTo(select: HTMLSelectElement, key: string, value: string) {
  fireEvent.keyDown(select, { key })
  fireEvent.change(select, { target: { value } })
}

/** Past the key's own task: what a later change of the select would arrive in. */
const nextTask = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

describe("a select that commits a choice", () => {
  it("shows the value an arrow moved to and commits it on Enter alone", async () => {
    const { commits, select, current } = renderChoice("commit")
    keyTo(select, "ArrowDown", "b")
    await nextTask()
    keyTo(select, "ArrowDown", "c")
    await nextTask()
    expect(select.value).toBe("c")
    expect(commits).toEqual([])
    fireEvent.keyDown(select, { key: "Enter" })
    expect(commits).toEqual(["c"])
    expect(current()).toBe("c")
    expect(select.value).toBe("c")
  })

  it("commits a pick from the open list at once, and nothing for the value it holds", async () => {
    const { commits, select } = renderChoice("revert")
    fireEvent.keyDown(select, { key: " " })
    await nextTask()
    fireEvent.change(select, { target: { value: "b" } })
    expect(commits).toEqual(["b"])
    fireEvent.change(select, { target: { value: "b" } })
    fireEvent.keyDown(select, { key: "Enter" })
    expect(commits).toEqual(["b"])
  })

  it("a letter whose character arrives a task after its keydown only shows its value", async () => {
    const { commits, select } = renderChoice("commit")
    fireEvent.keyDown(select, { key: "c" })
    await nextTask()
    fireEvent.keyPress(select, { key: "c", charCode: 99 })
    fireEvent.change(select, { target: { value: "c" } })
    await nextTask()
    expect(select.value).toBe("c")
    expect(commits).toEqual([])
  })

  it("Escape shows the current value again; a key back to it shows it too", async () => {
    const { commits, select } = renderChoice("commit")
    keyTo(select, "End", "c")
    fireEvent.keyDown(select, { key: "Escape" })
    expect(select.value).toBe("a")
    keyTo(select, "ArrowDown", "b")
    keyTo(select, "ArrowUp", "a")
    await nextTask()
    fireEvent.keyDown(select, { key: "Enter" })
    fireEvent.blur(select)
    expect(commits).toEqual([])
  })

  it("leaving it commits what a key showed, or shows the current value again, by `leave`", async () => {
    const committing = renderChoice("commit")
    keyTo(committing.select, "ArrowDown", "b")
    await nextTask()
    fireEvent.blur(committing.select)
    expect(committing.commits).toEqual(["b"])
    expect(committing.current()).toBe("b")
    cleanup()

    const reverting = renderChoice("revert")
    keyTo(reverting.select, "ArrowDown", "b")
    await nextTask()
    fireEvent.blur(reverting.select)
    expect(reverting.select.value).toBe("a")
    expect(reverting.commits).toEqual([])
  })
})
