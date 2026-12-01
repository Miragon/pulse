type CssVarName = `--${string}`

/**
 * The density roles (`src/theme.css`): compact by default, in rem on the Miragon guide's
 * shell ladder (`--cd-shell-zeile` 40 px, `-eintrag` 36, `-ziel` 32, `-rand` 12 at a 16 px
 * root), the comfortable step under `any-pointer: coarse` and `[data-density="comfortable"]`.
 * Mode-independent, and no colour: the one set of roles that switches under a media query.
 */
export const DENSITY_ROLES = [
  "--bar-h",
  "--toolbar-h",
  "--entry-h",
  "--control-h",
  "--control-h-xs",
  "--control-h-lg",
  "--row-h",
  "--cell-px",
  "--cell-py",
  "--gutter",
  "--section-gap",
  "--segment-h",
  "--button-radius",
  "--badge-h",
] as const satisfies readonly CssVarName[]

/**
 * The text of a field (`Input`, `Textarea`, `NativeSelect`, `SearchField`): 13 px, 16 px on a
 * coarse pointer, where iOS zooms into a focused field whose text is smaller, and 13 px again
 * where a host pins the compact step (`data-density="compact"`, the editors on a touch laptop).
 * Density never scales type: `data-density="comfortable"` alone leaves it at 13 px.
 */
export const FIELD_TEXT_ROLE = "--field-text" satisfies CssVarName

/** The roles that switch under a media query (the pointer) and the density marks. */
export const POINTER_ROLES = [...DENSITY_ROLES, FIELD_TEXT_ROLE] as const

/**
 * The role-token contract: every variable the kit defines for components
 * to use (`src/theme.css`), in light and, for colours, dark. Components in this
 * package, and in apps built on it, style through these names only, never
 * through raw colours or Tailwind palette classes. The neutrals carry the
 * values of the Miragon guide's `--cd-ui-*` roles (`--background` grund,
 * `--card` flaeche, `--popover` and `--raised` flaeche-hoch, `--accent` hover,
 * `--border` linie, `--interaction` interaktion, `--<tone>-surface` the status
 * surface). The field's text role and the density roles close the list.
 */
export const ROLE_TOKENS = [
  "--background",
  "--card",
  "--popover",
  "--raised",
  "--muted",
  "--accent",
  "--secondary",
  "--foreground",
  "--muted-foreground",
  "--border",
  "--input",
  "--primary",
  "--primary-foreground",
  "--primary-hover",
  "--interaction",
  "--link",
  "--ring",
  "--focus",
  "--focus-width",
  "--success",
  "--warning",
  "--danger",
  "--info",
  "--success-soft",
  "--warning-soft",
  "--danger-soft",
  "--info-soft",
  "--success-surface",
  "--warning-surface",
  "--danger-surface",
  "--info-surface",
  "--success-ink",
  "--warning-ink",
  "--danger-ink",
  "--info-ink",
  "--destructive",
  // The data-viz ramp, in the order a chart's series take it (theme.css documents each step).
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  // A heat grid's red bands for open incidents, from --danger toward the card (K7 of #768).
  "--chart-danger-1",
  "--chart-danger-2",
  "--chart-danger-3",
  "--chart-danger-4",
  "--chart-danger-5",
  "--radius-sm",
  "--radius-md",
  "--radius-lg",
  "--radius-pill",
  "--shadow-1",
  "--shadow-2",
  "--shadow-3",
  "--scrim",
  "--motion-fast",
  "--motion-base",
  "--motion-slow",
  "--ease",
  "--font-sans",
  "--font-mono",
  "--text-title",
  "--text-section",
  "--text-body",
  "--text-dense",
  "--text-small",
  FIELD_TEXT_ROLE,
  ...DENSITY_ROLES,
] as const satisfies readonly CssVarName[]
