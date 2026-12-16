import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { Button, usePortalContainer, Icon } from "@miragon/pulse-ui"
import { Ellipsis } from "lucide-react"

const GAP = 4

/** The kit's dialog, which a menu inside it goes into (`layerOf`). */
const DIALOG = '[data-slot="dialog-content"]'

interface Placement {
  top: number
  right: number
}

/**
 * Where the panel goes: into the dialog that holds the button, where Radix keeps the pointer, the
 * focus and the outside click to itself while its modal leaves the rest of the document inert
 * (#576); else the theme scope's overlay node, else the body.
 */
function layerOf(button: HTMLElement, portal: HTMLElement | null): HTMLElement {
  return button.closest<HTMLElement>(DIALOG) ?? portal ?? document.body
}

/**
 * The top right corner of the box a `fixed` panel is placed in, in the viewport's coordinates: the
 * viewport's own, or in a dialog the dialog's, whose transform makes it the panel's containing
 * block: where the hidden panel's `top: 0; right: 0` put it.
 */
function cornerOf(panel: HTMLElement): Placement {
  if (!panel.parentElement?.matches(DIALOG)) return { top: 0, right: window.innerWidth }
  const box = panel.getBoundingClientRect()
  return { top: box.top, right: box.right }
}

/** Over the button when there is no room below: an inline chat frame is only as tall as its content. */
function placePanel(
  button: DOMRect,
  panelHeight: number,
  frameHeight: number,
  corner: Placement,
): Placement {
  const below = button.bottom + GAP
  const fitsBelow = below + panelHeight <= frameHeight
  const top = fitsBelow ? below : Math.max(GAP, button.top - GAP - panelHeight)
  const right = Math.max(GAP, window.innerWidth - button.right)
  return { top: top - corner.top, right: right - (window.innerWidth - corner.right) }
}

/** An entry that rendered nothing is not one. */
function menuItems(panel: HTMLElement | null): HTMLElement[] {
  return panel ? [...panel.querySelectorAll<HTMLElement>('[role="menuitem"]')] : []
}

function nextItem(items: HTMLElement[], current: number, key: string): HTMLElement | null {
  const last = items.length - 1
  if (last < 0) return null
  if (key === "ArrowDown") return items[current >= last ? 0 : current + 1]
  if (key === "ArrowUp") return items[current <= 0 ? last : current - 1]
  if (key === "Home") return items[0]
  if (key === "End") return items[last]
  return null
}

/**
 * #322 U20, CI §8/§12 menu button: arrows/Home/End move, Escape returns focus to the button,
 * Tab, an outside click, scroll or resize close it. Portaled into the theme scope's overlay node and placed
 * `fixed`: a pinned action column is a stacking context per row, so an in-cell panel would
 * paint under the next rows and lose its clicks. Inside a dialog it goes into the dialog
 * (`layerOf`), and its Escape closes the menu alone. A row's further actions: its button is the
 * 24 px icon-xs, like every action in a row, so the row keeps the row height.
 */
export function MoreActions({ label, children }: { label: string; children: ReactNode }) {
  // Where the open menu sits; null while it is closed.
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  const open = layer !== null
  const [placement, setPlacement] = useState<Placement | null>(null)
  const panelId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const portalContainer = usePortalContainer()
  const measurePanel = useCallback((panel: HTMLDivElement | null) => {
    panelRef.current = panel
    if (!panel || !buttonRef.current) return
    setPlacement(
      placePanel(
        buttonRef.current.getBoundingClientRect(),
        panel.offsetHeight,
        window.innerHeight,
        cornerOf(panel),
      ),
    )
  }, [])

  const close = useCallback((refocus: boolean) => {
    setLayer(null)
    if (refocus) buttonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (open && placement) menuItems(panelRef.current)[0]?.focus({ preventScroll: true })
  }, [open, placement])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        close(false)
      }
    }
    // Ahead of everything else: the open menu is the top layer, so its Escape is not the dialog's.
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopPropagation()
      close(true)
    }
    const onMove = () => close(false)
    document.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("scroll", onMove, true)
    window.addEventListener("resize", onMove)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("scroll", onMove, true)
      window.removeEventListener("resize", onMove)
    }
  }, [open, close])

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      // The menu lives at the end of the theme scope, so Tab goes on from the button.
      close(true)
      return
    }
    const items = menuItems(panelRef.current)
    const next = nextItem(items, items.indexOf(document.activeElement as HTMLElement), event.key)
    if (!next) return
    event.preventDefault()
    next.focus({ preventScroll: true })
  }

  // The panel is a portal, whose click React bubbles to the row that holds the button, outside the
  // row in the document: a row opens nothing on its menu's entries (`ListRow`), so it ends here.
  const onMenuClick = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if ((event.target as Element).closest('[role="menuitem"]')) close(true)
  }

  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={(event) => {
          const button = event.currentTarget
          setPlacement(null)
          setLayer((was) => (was ? null : layerOf(button, portalContainer)))
        }}
      >
        <Icon icon={Ellipsis} />
      </Button>
      {layer &&
        createPortal(
          <div
            ref={measurePanel}
            id={panelId}
            role="menu"
            aria-label={label}
            aria-orientation="vertical"
            data-slot="more-actions"
            style={
              placement
                ? { position: "fixed", top: placement.top, right: placement.right }
                : { position: "fixed", visibility: "hidden", top: 0, right: 0 }
            }
            className="border-border bg-popover text-popover-foreground shadow-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 z-50 flex min-w-max flex-col rounded-md border p-1.5"
            onKeyDown={onMenuKeyDown}
            onClick={onMenuClick}
          >
            {children}
          </div>,
          layer,
        )}
    </>
  )
}
