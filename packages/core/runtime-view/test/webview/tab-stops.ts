export function tabStopsInDocumentOrder(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>("button, input, [tabindex]:not([tabindex='-1'])"),
  ].filter((stop) => stop.tabIndex >= 0 && !stop.matches(":disabled") && stop.offsetParent !== null)
}

export const stopName = (stop: HTMLElement): string | null =>
  stop.getAttribute("aria-label") ?? stop.textContent

const isLastStopInAColumnRightOfEveryEarlierStop = (
  box: DOMRect,
  earlier: readonly DOMRect[],
  stopCount: number,
): boolean => earlier.length === stopCount - 1 && earlier.every((other) => box.left >= other.right)

export function stopsShownAboveLeftOfOrOverAnEarlierStop(stops: readonly HTMLElement[]): string[] {
  return stops.slice(1).flatMap((stop, at) => {
    const box = stop.getBoundingClientRect()
    const earlier = stops.slice(0, at + 1).map((each) => each.getBoundingClientRect())
    const covers = earlier.some((other) => {
      const across = box.left < other.right && other.left < box.right
      return across && box.top < other.bottom && other.top < box.bottom
    })
    const before = earlier[at]!
    const above =
      box.bottom <= before.top &&
      !isLastStopInAColumnRightOfEveryEarlierStop(box, earlier, stops.length)
    const sameLine = box.top < before.bottom && box.bottom > before.top
    const misplaced = covers || above || (sameLine && box.left < before.left)
    return misplaced ? [stopName(stop) ?? stop.outerHTML.slice(0, 80)] : []
  })
}
