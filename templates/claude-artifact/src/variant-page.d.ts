/**
 * The page of the copy's variant, which vite.config.ts resolves (`VARIANT_PAGES`): `pnpm build`,
 * `pnpm dev` and `pnpm shot` read it through src/page.tsx. Its type is every variant page's, a
 * component that takes nothing it must be given.
 */
declare module "virtual:variant-page" {
  import type { ComponentType } from "react"

  export const Page: ComponentType
}
