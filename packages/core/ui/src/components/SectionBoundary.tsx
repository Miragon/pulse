import { Component, useCallback, useState, type ReactNode, type RefObject } from "react"
import type { SectionStateMessages } from "../locale/message-types.js"
import type { SectionFailure } from "../locale/page-errors.js"

/** What a section's content threw on the data it got: anything, since a page may throw anything. */
export interface Unshown {
  readonly error: unknown
  readonly data: unknown
}

interface SectionBoundaryProps {
  /** The section's region: it takes the focus a control of the content held when that throws. */
  readonly region: RefObject<HTMLElement | null>
  /** Hears what the content threw: the section then says it in the content's place. */
  readonly onThrow: (error: unknown) => void
  /** Hears that the content rendered: a failure it said before goes. */
  readonly onShown: () => void
  readonly children: ReactNode
}

interface BoundaryState {
  readonly failed: boolean
}

/** Focus went with the element that held it: the document has it, or nothing does. */
function focusDropped(): boolean {
  return document.activeElement === null || document.activeElement === document.body
}

/**
 * A section's own error boundary around its content, inside the section's region, so content
 * that throws on its data takes down nothing but itself: the region and the page around it stay,
 * and focus on a control of the content moves to the region (WCAG 2.4.3), as a section's Try
 * again keeps it. React reports what it catches on the console. A boundary tries its content
 * once: the section mounts a fresh one for every try after a throw.
 */
export class SectionBoundary extends Component<SectionBoundaryProps, BoundaryState> {
  state = { failed: false }

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true }
  }

  componentDidMount(): void {
    if (!this.state.failed) this.props.onShown()
  }

  /** Before the content goes: the element of it that holds focus, if one does. */
  getSnapshotBeforeUpdate(_: SectionBoundaryProps, last: BoundaryState): Element | null {
    const region = this.props.region.current
    const active = document.activeElement
    if (last.failed || !this.state.failed || region === null || active === region) return null
    return active !== null && region.contains(active) ? active : null
  }

  componentDidUpdate(_: SectionBoundaryProps, __: BoundaryState, focused: Element | null): void {
    if (focused !== null && !focused.isConnected && focusDropped()) {
      this.props.region.current?.focus({ preventScroll: true })
    }
  }

  componentDidCatch(error: unknown): void {
    this.props.onThrow(error)
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

interface Thrown extends Unshown {
  /** When the read that brought `data` answered. */
  readonly answeredAt: number | undefined
}

interface Throws {
  /** What the content threw last, until it shows again. */
  readonly last: Thrown | undefined
  /** How often the content threw: the key of the boundary of the next try, a fresh one each. */
  readonly count: number
}

/** A section's content that threw, as `SectionState` shows it. */
export interface UnshownState {
  /** What the content threw, until it shows again: the failure the section says. */
  readonly thrown: Unshown | undefined
  /**
   * The failure stands: the section has the answer the content threw on. Else the content is
   * tried again on the section's data, the failure on screen till it shows.
   */
  readonly standing: boolean
  /** The key of the content's boundary: a fresh one for each try after a throw. */
  readonly tries: number
  readonly onThrow: (error: unknown) => void
  readonly onShown: () => void
}

/**
 * What the content threw on `data`, until it shows again, and when to try it again: on other
 * data (the same data fails the same way), or on a later answer (`answeredAt`), an equal one
 * included, since the content's own state may have thrown.
 */
export function useUnshown(data: unknown, answeredAt: number | undefined): UnshownState {
  const [throws, setThrows] = useState<Throws>({ last: undefined, count: 0 })
  const { last } = throws
  const onThrow = useCallback(
    (error: unknown) => {
      setThrows(({ count }) => ({ last: { error, data, answeredAt }, count: count + 1 }))
    },
    [data, answeredAt],
  )
  const onShown = useCallback(() => {
    setThrows((was) => (was.last === undefined ? was : { ...was, last: undefined }))
  }, [])
  const standing =
    last !== undefined && Object.is(last.data, data) && last.answeredAt === answeredAt
  return { thrown: last, standing, tries: throws.count, onThrow, onShown }
}

/** The thrown text for "Details": an error's or an object's message, a thrown string; else none. */
function thrownText(error: unknown): string {
  if (typeof error === "string") return error.trim()
  if (typeof error !== "object" || error === null) return ""
  const { message } = error as { readonly message?: unknown }
  return typeof message === "string" ? message.trim() : ""
}

/**
 * The failure a section says once its content threw on its data: the read's words for it
 * (`describe`, `SectionStateValue.renderFailure`), else the kit's with the thrown text under
 * Details. Permanent either way: a retry that brings the same data fails the same way.
 */
export function renderFailureOf(
  { error }: Unshown,
  describe: ((error: unknown) => SectionFailure) | undefined,
  words: SectionStateMessages,
): SectionFailure {
  if (describe !== undefined) return { ...describe(error), permanent: true }
  const details = thrownText(error)
  return {
    title: words.renderFailed,
    hint: words.renderFailedHint,
    ...(details === "" ? {} : { details }),
    permanent: true,
  }
}
