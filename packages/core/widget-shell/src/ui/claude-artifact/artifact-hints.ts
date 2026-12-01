import { NEUTRAL_PAGE_HINTS, type PageHints } from "../page-hints.js"

/**
 * A Claude artifact's words of what to do after a failure (`describeError`'s `pageHints`): a page
 * outside Pulse's (`NEUTRAL_PAGE_HINTS`, which name the server and whoever runs it or published
 * the page, never a chat, Pulse's start page or a list), with the place where the viewer manages
 * the page's connectors, claude.ai's settings (`connectionPlace`), which the words of a refused
 * connector name after it ("Reconnect to Pulse in claude.ai, in Settings under Connectors, then
 * try again.").
 */
export const ARTIFACT_PAGE_HINTS: PageHints = {
  en: { ...NEUTRAL_PAGE_HINTS.en, connectionPlace: "in claude.ai, in Settings under Connectors" },
  de: {
    ...NEUTRAL_PAGE_HINTS.de,
    connectionPlace: "in claude.ai in den Einstellungen unter Connectors",
  },
}
