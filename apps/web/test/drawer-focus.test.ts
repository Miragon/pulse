// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { focusAfterDrawer, MENU_PART } from "../src/frame/drawer-focus.js"

/**
 * Where the focus goes as the page's drawer closes (#696 F142), in the order the frame defines: the
 * control that opened it, the page's menu that shows, the navigation's entry of the place beside
 * the view, its search; a control that does not show (a menu the stylesheet hides from 64rem on)
 * never takes it. The drawer in the page: drawer.test.tsx, and test:web's drawer.spec.ts.
 */

afterEach(() => {
  document.body.innerHTML = ""
})

/** The page's parts the drawer's close may hand the focus to; `hidden` the ones that show not. */
function page({ hidden = [], current = true }: { hidden?: string[]; current?: boolean } = {}) {
  document.body.innerHTML = `
    <header data-slot="page-side">
      <div data-slot="page-side-panel">
        <input id="search" />
        <nav><a id="entry" href="/app/jobs" ${current ? 'aria-current="page"' : ""}>Jobs</a></nav>
      </div>
    </header>
    <button id="opener" data-part="${MENU_PART}">Menu</button>
    <button id="bar" data-part="${MENU_PART}">Menu</button>`
  for (const id of hidden) document.getElementById(id)!.style.display = "none"
  return (id: string) => document.getElementById(id)!
}

describe("the focus as the page's drawer closes", () => {
  it("goes back to the menu that opened it where it shows", () => {
    const part = page()
    focusAfterDrawer(part("opener"))
    expect(document.activeElement).toBe(part("opener"))
  })

  it("goes to the page's menu that shows where the one that opened it shows no more", () => {
    const part = page({ hidden: ["opener"] })
    focusAfterDrawer(part("opener"))
    expect(document.activeElement).toBe(part("bar"))
  })

  it("goes to the navigation's entry of the place where no menu shows, else to its search", () => {
    const part = page({ hidden: ["opener", "bar"] })
    focusAfterDrawer(part("opener"))
    expect(document.activeElement).toBe(part("entry"))

    const elsewhere = page({ hidden: ["opener", "bar"], current: false })
    focusAfterDrawer(null)
    expect(document.activeElement).toBe(elsewhere("search"))
  })

  it("leaves the focus where it is where nothing it names shows", () => {
    const part = page({ hidden: ["opener", "bar", "search", "entry"] })
    const before = document.activeElement
    focusAfterDrawer(part("opener"))
    expect(document.activeElement).toBe(before)
  })
})
