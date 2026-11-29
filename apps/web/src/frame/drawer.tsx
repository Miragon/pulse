import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react"
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Icon,
  useResetOnChange,
} from "@miragon/pulse-ui"
import type { HostChrome } from "@miragon/pulse-widget-shell/widgets"
import { Menu, X } from "lucide-react"
import { useT } from "../messages/index.js"
import { useWide } from "../screens/use-wide.js"
import { focusAfterDrawer, MENU_PART } from "./drawer-focus.js"

/** The drawer's state, which the page's menu button reads wherever a view puts it. */
interface DrawerState {
  readonly open: boolean
  /** Opens the drawer from `opener`, which the focus goes back to as it closes. */
  readonly show: (opener: HTMLElement) => void
}

const DrawerContext = createContext<DrawerState>({ open: false, show: () => undefined })

/**
 * The page's menu button: under 64rem the first element of every view bar (and of the page's own
 * row where a view shows none), which opens the navigation in the drawer; from 64rem on, where
 * the navigation stands beside the view, it takes no room.
 */
function MenuButton() {
  const t = useT()
  const { open, show } = useContext(DrawerContext)
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={t("nav.menu")}
      title={t("nav.menu")}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-part={MENU_PART}
      onClick={(event) => {
        show(event.currentTarget)
      }}
      className="lg:hidden"
    >
      <Icon icon={Menu} />
    </Button>
  )
}

/** The page's menu, which the frame hands its views as their bar's first element. */
export const PAGE_MENU = <MenuButton />

/** What the page offers its views (`PageView`'s `chrome`): it navigates itself, its menu first. */
export const PAGE_CHROME: HostChrome = { menu: PAGE_MENU }

/** What the drawer's navigation does with the drawer. */
export interface DrawerControls {
  /**
   * Closes it as the page moves on (an entry): the page then hands focus to the new view's
   * heading, never back to the menu button.
   */
  readonly moveOn: () => void
  /**
   * Closes it, the focus back to the menu: where the page says something above the view's bar
   * (a sign-out that did not go through), which the modal drawer covers and hides from a screen
   * reader.
   */
  readonly close: () => void
}

/**
 * The navigation under 64rem: pulse-ui's dialog as a drawer from the left (its scrim, its
 * focus trap, Escape), the product's name and its close button in its first row. `children`
 * renders the navigation with the drawer's controls; `onClosed` places the focus as it closes.
 */
function NavDrawer({
  open,
  onOpenChange,
  controls,
  onClosed,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  controls: DrawerControls
  onClosed: () => void
  children: (drawer: DrawerControls) => ReactNode
}) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side="left"
        showCloseButton={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onClosed()
        }}
      >
        <div className="min-h-bar ps-gutter flex items-center justify-between gap-2 pe-2">
          <DialogTitle className="text-dense text-foreground font-semibold">
            {t("frame.product")}
          </DialogTitle>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("nav.close")}
              title={t("nav.close")}
            >
              <Icon icon={X} />
            </Button>
          </DialogClose>
        </div>
        {children(controls)}
      </DialogContent>
    </Dialog>
  )
}

/**
 * The drawer of the page's navigation and the state its menu button reads: `children` is the page
 * (its menu buttons open the drawer), `navigation` what the drawer holds, given the drawer's
 * controls (`DrawerControls`). It closes as the page moves (`moves`: an entry, Back, Forward), the
 * focus on the new view's heading, and as the window grows to 64rem, where the navigation stands
 * beside the view; any other close hands the focus back to the menu that opened it, else to the
 * place `focusAfterDrawer` defines, never the body.
 */
export function Drawer({
  navigation,
  moves,
  children,
}: {
  navigation: (drawer: DrawerControls) => ReactNode
  /** How often the page moved itself, which the router counts. */
  moves: number
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  // Closed as the page moves on: the page hands focus to the new view's heading itself.
  const [moving, setMoving] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const controls: DrawerControls = {
    moveOn: () => {
      setMoving(true)
      setOpen(false)
    },
    close: () => setOpen(false),
  }
  useResetOnChange(moves, () => {
    if (open) controls.moveOn()
  })
  // The drawer opens under 64rem alone, where its menu shows: the window grew past it.
  useResetOnChange(useWide(), () => {
    setOpen(false)
  })
  const state = useMemo<DrawerState>(
    () => ({
      open,
      show: (from) => {
        opener.current = from
        setOpen(true)
      },
    }),
    [open],
  )
  return (
    <DrawerContext.Provider value={state}>
      {children}
      <NavDrawer
        open={open}
        onOpenChange={setOpen}
        controls={controls}
        onClosed={() => {
          if (!moving) focusAfterDrawer(opener.current)
          setMoving(false)
        }}
      >
        {navigation}
      </NavDrawer>
    </DrawerContext.Provider>
  )
}
