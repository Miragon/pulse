export function tabStopsInDocumentOrder(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>("button, input, [tabindex]:not([tabindex='-1'])"),
  ].filter((stop) => stop.tabIndex >= 0 && !stop.matches(":disabled") && stop.offsetParent !== null)
}

export const stopName = (stop: HTMLElement): string | null =>
  stop.getAttribute("aria-label") ?? stop.textContent

export function stopsShownAboveLeftOfOrOverAnEarlierStop(stops: readonly HTMLElement[]): string[] {
  return stops.slice(1).flatMap((stop, at) => {
    const box = stop.getBoundingClientRect()
    const covers = stops.slice(0, at + 1).some((earlier) => {
      const other = earlier.getBoundingClientRect()
      const across = box.left < other.right && other.left < box.right
      return across && box.top < other.bottom && other.top < box.bottom
    })
    const before = stops[at]!.getBoundingClientRect()
    const above = box.bottom <= before.top
    const sameLine = box.top < before.bottom && box.bottom > before.top
    const misplaced = covers || above || (sameLine && box.left < before.left)
    return misplaced ? [stopName(stop) ?? stop.outerHTML.slice(0, 80)] : []
  })
}
