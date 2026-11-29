import { ErrorState, useLocale } from "@miragon/pulse-ui"
import { describeError } from "@miragon/pulse-widget-shell/widgets"

/**
 * A failed write at the control that ran it, as its dialog shows one: what happened and the way
 * out, the engine's own text only under "Details". The toast names the object (#322 U9). Said
 * aloud only where nothing said it before (`said`, the action's `errorSaid`): a toast or the
 * write's dialog says a failure once, and the line then stays on screen, no second live region.
 */
export function WriteError({
  error,
  said,
  className,
}: {
  error: unknown
  /** A toast or the write's dialog said the failure aloud already. */
  said: boolean
  className?: string
}) {
  const locale = useLocale()
  if (!error) return null
  const described = describeError(error, locale)
  return (
    <ErrorState
      variant="inline"
      role={said ? "none" : "alert"}
      title={described.title}
      description={described.hint}
      details={described.details ?? undefined}
      className={className}
    />
  )
}
