/**
 * What is costly to build and cheap to keep (an `Intl` formatter, a canonical locale tag), kept by
 * its key in a small map: at most {@link KEPT} values a map, the oldest dropped first, so a page
 * that writes in ever new locales or styles never grows one without limit.
 */

/** The most values a map keeps: a page writes in a few locales and styles, never this many. */
export const KEPT = 32

/** The value of `key` in `kept`: built by `make` on its first call, kept from then on. */
export function keptValue<T>(kept: Map<string, T>, key: string, make: () => T): T {
  let value = kept.get(key)
  if (value === undefined) {
    value = make()
    if (kept.size >= KEPT) kept.delete(kept.keys().next().value as string)
    kept.set(key, value)
  }
  return value
}
