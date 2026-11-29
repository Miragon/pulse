import { useCallback } from "react"
import { useToast } from "@miragon/pulse-ui"
import { useT } from "../messages/index.js"

/** A text the page copies, and how the toast names it ("the instance ID", "the link"). */
export interface PageCopy {
  readonly text: string
  readonly label: string
}

/**
 * The page's copy of a text: on the clipboard, and a toast that names what it copied, or that it
 * could not (the browser refused the clipboard, or a page served without a secure context, plain
 * http beyond loopback, has none).
 */
export function usePageCopy(): (copy: PageCopy) => void {
  const t = useT()
  const toast = useToast()
  return useCallback(
    (copy: PageCopy) => {
      const done = () =>
        toast.show({ tone: "success", title: t("copy.done", { label: copy.label }) })
      const failed = () =>
        toast.show({
          tone: "danger",
          title: t("copy.failed", { label: copy.label }),
          description: t("copy.failedHint"),
        })
      const clipboard = navigator.clipboard as Clipboard | undefined
      if (clipboard === undefined) {
        failed()
        return
      }
      clipboard.writeText(copy.text).then(done, failed)
    },
    [t, toast],
  )
}
