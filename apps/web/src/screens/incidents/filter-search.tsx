import { useState } from "react"
import { Field, formatCount, SearchField, useResetOnChange } from "@miragon/pulse-ui"
import { useT } from "../../messages/index.js"
import { INCIDENTS_SEARCH_MOST, type IncidentsFilter } from "../../router/incidents-address.js"

/** A search applies once the typing pauses this long, or at once on Enter, as the engine screen's. */
const SEARCH_DELAY_MS = 400

/**
 * The search of the incident screen's filter: what the causes or a cause's rows hold, never a
 * count, named by its label (for screen readers alone, as the navigation's search). A text longer
 * than the cause list's feed takes (`INCIDENTS_SEARCH_MOST`, trimmed) is said next to the field,
 * which it marks invalid (pulse-ui's `Field`), and searches nothing: the filter keeps what it had
 * until the text is shortened. The field never cuts it.
 */
export function FilterSearch({
  filter,
  onFilter,
  label,
  placeholder,
}: {
  readonly filter: IncidentsFilter
  readonly onFilter: (filter: IncidentsFilter) => void
  readonly label: string
  readonly placeholder: string
}) {
  const t = useT()
  const [tooLong, setTooLong] = useState(false)
  useResetOnChange(filter.search, () => {
    setTooLong(false)
  })
  return (
    <Field
      label={label}
      error={
        tooLong
          ? t("screen.incidents.tooLong", { most: formatCount(INCIDENTS_SEARCH_MOST) })
          : undefined
      }
      className="[&>label]:sr-only"
    >
      <SearchField
        value={filter.search ?? ""}
        onChange={(search) => {
          const long = search.length > INCIDENTS_SEARCH_MOST
          setTooLong(long)
          if (!long) onFilter({ ...filter, search: search === "" ? undefined : search })
        }}
        delayMs={SEARCH_DELAY_MS}
        placeholder={placeholder}
      />
    </Field>
  )
}
