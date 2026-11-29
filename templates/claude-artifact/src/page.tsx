import { App } from "./app.tsx"
import { VARIANT } from "./page.config.ts"
import { ScreenApp } from "./screen-app.tsx"

/**
 * The page of this copy's variant (VARIANT of src/page.config.ts): the process dashboard over the
 * Camunda 7 tools, or the process screen of an engine of every dialect. The artifact, the dev page
 * and the live dev page mount it; a build holds the variant's page alone.
 */
export const Page = VARIANT === "camunda8" ? ScreenApp : App
