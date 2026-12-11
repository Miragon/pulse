/**
 * The types of scripts/kit-surface-reader.mjs, the reader of the kit surface (K1 of #768), for the
 * TypeScript of each kit package's golden test (test/kit-surface.test.ts).
 */

/** A name as the golden holds it: its declared text and, when marked, its deprecation's text. */
export interface KitName {
  readonly declared: string
  readonly deprecated?: string
}

/** A package's golden: its kit names by entry specifier, and the declarations they reach. */
export interface KitSurface {
  readonly $comment: string
  readonly entries: Readonly<Record<string, Readonly<Record<string, KitName>>>>
  readonly reached: Readonly<Record<string, KitName>>
}

/** What the reader finds in a package's built declarations. */
export interface KitSurfaceRead {
  /** The golden's object. */
  readonly surface: KitSurface
  /** `<entry>: <name> (named by <name>)`: a name a partly listed entry must list. */
  readonly unlisted: readonly string[]
  /** `<entry>: <name>`: a listed name its entry does not export. */
  readonly missing: readonly string[]
  /**
   * Over every entry: a type of the package's own a signature names that no entry exports and
   * UNEXPORTED_TYPES does not list, and a listed one an entry exports or no signature names.
   */
  readonly unexported: readonly string[]
}

/** The kit surface by package, by entry: "every name" or the names of it in the kit. */
export type KitSurfaceList = Readonly<
  Record<string, Readonly<Record<string, string | readonly string[]>>>
>

/** Where a package keeps its golden, relative to the package. */
export declare const KIT_SURFACE_GOLDEN: string

/** How the reader reads a package: by `surface` (KIT_SURFACE), from its sources or its dist. */
export interface ReadKitSurfaceOptions {
  readonly surface?: KitSurfaceList
  /** Read the declarations the package's build would write now, emitted in memory, not dist/. */
  readonly fromSource?: boolean
  /** The types that stay unexported, by package, by name, with why (UNEXPORTED_TYPES). */
  readonly unexportedTypes?: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/** The kit part of the package at `packageDir`, its dist built unless `fromSource`. */
export declare function readKitSurface(
  packageDir: string,
  options?: ReadKitSurfaceOptions,
): KitSurfaceRead

/**
 * `unexported` alone, of a published library the kit lists no entry of (the engine module), its
 * dist built unless `fromSource`.
 */
export declare function readUnexportedTypes(
  packageDir: string,
  options?: Omit<ReadKitSurfaceOptions, "surface">,
): string[]

/** The golden's text for `surface`, as golden:update writes it. */
export declare function renderKitSurface(surface: KitSurface): string

/** Each name new, gone or changed between a golden's text and the surface read now. */
export declare function kitSurfaceDrift(goldenText: string, surface: KitSurface): string[]
