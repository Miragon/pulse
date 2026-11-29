import { useMemo } from "react"
import type { InstanceSlots, ScreenLinkProps } from "@miragon/pulse-blocks"
import { cn, FOCUS_RING } from "@miragon/pulse-ui"
import { PageLink, type Navigate } from "../../router/page-link.js"
import { usePageCopy } from "../page-copy.js"
import { PagePlainTable, targetUrl } from "../slots.js"

/** A link of a block, in the page's quiet look: underlined text in the link's colour. */
const LINK = cn(
  "text-link rounded-xs underline decoration-1 underline-offset-3 hover:decoration-2",
  FOCUS_RING,
)

/**
 * The slots the page brings to an instance's blocks: its plain table at the height its tab leaves
 * it, its link to a target (a real `<a href>` of the page's router, so Ctrl or Cmd with a click and
 * a middle click open a new tab) and its copy (`usePageCopy`). The page writes nothing, so it fills
 * no write slot.
 */
export function useInstanceSlots(navigate: Navigate): InstanceSlots {
  const onCopy = usePageCopy()
  const Link = useMemo(
    () =>
      function PageTargetLink({ rel, target, title, children }: ScreenLinkProps) {
        return (
          <PageLink
            href={targetUrl(target)}
            navigate={navigate}
            title={title}
            data-rel={rel}
            className={LINK}
          >
            {children}
          </PageLink>
        )
      },
    [navigate],
  )
  return useMemo(() => ({ PlainTable: PagePlainTable, Link, onCopy }), [Link, onCopy])
}
