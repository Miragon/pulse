/**
 * The page of this copy's variant (VARIANT of src/page.config.ts): the process dashboard over the
 * Camunda 7 tools, the process screen of an engine of every dialect, or the page of a server of
 * your own. The artifact, the dev page and the live dev page mount it. vite.config.ts resolves
 * `virtual:variant-page` to the variant's page alone (`VARIANT_PAGES`), so a build holds no other
 * variant's code and a copy may delete the other variants' files.
 */
export { Page } from "virtual:variant-page"
