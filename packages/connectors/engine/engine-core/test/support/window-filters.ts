export const START_BOUNDS = ["startedAfter", "startedBefore"] as const
export const END_BOUNDS = ["endedAfter", "endedBefore"] as const
export const RAISE_BOUNDS = ["createdAfter", "createdBefore"] as const
export const INSTANCE_BOUNDS = [...START_BOUNDS, ...END_BOUNDS] as const

export function without<Filter extends object>(filter: Filter, keys: readonly string[]): Filter {
  return Object.fromEntries(Object.entries(filter).filter(([key]) => !keys.includes(key))) as Filter
}

export function hasAny(filter: object, keys: readonly string[]): boolean {
  return Object.keys(filter).some((key) => keys.includes(key))
}
