/** The page's menu buttons, wherever a view shows one (`data-part`). */
export const MENU_PART = "page-menu"

/** The navigation beside the view, which shows from 64rem on (the drawer holds its own copy). */
const SIDE = "[data-slot=page-side] [data-slot=page-side-panel]"

/** Whether `element` can take the focus now: in the document and shown. */
const shows = (element: HTMLElement | null): element is HTMLElement =>
  element !== null && element.checkVisibility()

/**
 * Where the focus goes as the drawer closes, unless the page moved on (the new view's heading then
 * takes it): the control that opened it, where it still shows; else the page's menu that shows now
 * (the bar of a view that replaced the one it opened from holds it); else, from 64rem on, where the
 * navigation stands beside the view and every menu hides, the navigation's entry of the place the
 * page shows, else its search. The first of them that shows takes the focus, never the body.
 */
export function focusAfterDrawer(opener: HTMLElement | null): void {
  const targets = [
    opener,
    ...document.querySelectorAll<HTMLElement>(`[data-part=${MENU_PART}]`),
    document.querySelector<HTMLElement>(`${SIDE} nav [aria-current=page]`),
    document.querySelector<HTMLElement>(`${SIDE} input`),
  ]
  targets.find(shows)?.focus()
}
