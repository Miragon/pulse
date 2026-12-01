import type { ErrorKind } from "./describe-error.js"
import type { Locale } from "./host-context.js"

/**
 * A page's words of what to do after a failure (`describeError` where its `followUp` is not
 * `chat`), for each kind whose chat words send the reader to the chat: on a page that posts to no
 * chat they say what to do there instead. Every other kind's hint is the same in both.
 * `connectionPlace` is where the viewer manages the page's connection ("at
 * claude.ai/customize/connectors"), a phrase the words of a refused connection put after its name
 * as it is (pulse-ui's `describePageError`, its `place`); a page whose connection has no such place
 * has none.
 */
export type PageHints = Readonly<
  Record<
    Locale,
    Readonly<Partial<Record<ErrorKind, string>>> & { readonly connectionPlace?: string }
  >
>

/**
 * The words of Pulse's own pages (the web app, a page that shows Pulse's views), which lead to
 * Pulse's start page: `mountApp`'s default where the page has a start page (`defaultPageHints`).
 * Only a page's host brings them (`ViewHost.pageHints`: `BrowserViewHost`, and `TestViewHost` off
 * a chat), so a chat's bundle carries none of them. Checked with the error words by
 * `kit-words.test.ts`.
 */
export const PAGE_HINTS: PageHints = {
  en: {
    // A view of one engine whose dialect its route does not read: the page shows the engine's
    // processes and instances on screens of its own, which its start page leads to.
    notServed:
      "Pulse shows its processes and instances on pages of their own. Open the engine from Pulse's start page.",
    unknownBoard: "Go to Pulse's start page, which shows this server's boards and engines.",
    invalidArguments:
      "You'll find the reason under Details. Open the view from Pulse's start page instead.",
    unexpectedAnswer: "If a reload doesn't help, ask whoever runs this server.",
    notOnServer:
      "The module behind it isn't active here. Pulse's start page shows what this server offers.",
    failed: "You'll find the reason under Details. Try again, or ask whoever runs this server.",
    unknown: "Try again. If it fails again, reload the page.",
  },
  de: {
    notServed:
      "Pulse zeigt ihre Prozesse und Instanzen auf eigenen Seiten. Öffne die Engine über die Startseite von Pulse.",
    unknownBoard: "Geh zur Startseite von Pulse. Sie zeigt die Boards und Engines dieses Servers.",
    invalidArguments:
      "Den Grund findest du unter Details. Öffne die Ansicht stattdessen von der Startseite von Pulse aus.",
    unexpectedAnswer: "Hilft Neuladen nicht, frag die Person, die den Server betreibt.",
    notOnServer:
      "Das zuständige Modul ist hier nicht aktiv. Die Startseite von Pulse zeigt, was dieser Server bietet.",
    failed:
      "Den Grund findest du unter Details. Versuch es noch mal oder frag die Person, die den Server betreibt.",
    unknown: "Versuch es noch mal. Klappt es wieder nicht, lade die Seite neu.",
  },
}

/**
 * The words of a page outside Pulse (a page of your own on the kit), where the kit's would send the
 * reader to a chat, to Pulse's start page, to another engine or back to a list: such a page has
 * none of them. `mountApp` takes them where a page names neither words nor a start page
 * (`defaultPageHints`); a page of your own with a start page passes them as its `pageHints`. The kinds any MCP
 * server's failure may be name the server and whoever runs it, never Pulse or an engine, which
 * such a server may not have; only the kinds of the Pulse server's own codes and texts (a refused
 * profile, an engine its tool does not read, a board it does not show, no engine named of
 * several, an engine it lacks, a process no version of which is deployed) name Pulse. A page has
 * no engine picker: the reads name the engine and the process, so whoever published the page
 * fixes them. They name no place where the viewer manages the page's connection
 * (`connectionPlace`): a page whose connection has one adds it, as a Claude artifact's
 * (`ARTIFACT_PAGE_HINTS`) adds claude.ai/customize/connectors.
 */
export const NEUTRAL_PAGE_HINTS: PageHints = {
  en: {
    profileRefused:
      "Whoever runs the Pulse server finds the reason in its log at startup and can fix the profile.",
    unreachable: "Try again in a moment. If it stays unreachable, ask whoever runs the server.",
    notFound: "It may have been deleted since the page read it. Refresh the page.",
    notServed:
      "This Pulse server doesn't read this engine with the tool the page calls. Ask whoever runs the server.",
    unknownBoard: "Ask whoever runs the Pulse server which boards it shows.",
    engineNotSelected:
      "Whoever published the page can name one of the engines listed under Details in its reads.",
    unknownEngine:
      "Whoever published the page can name one of the engines listed under Details instead.",
    unknownProcess: "Whoever published the page can fix the process its reads name.",
    invalidArguments:
      "You'll find the reason under Details. Whoever published the page can fix the call.",
    unexpectedAnswer: "Whoever published the page can fix it.",
    notOnServer: "This server doesn't offer the tool the page calls. Ask whoever runs the server.",
    failed: "You'll find the reason under Details. Try again, or ask whoever runs the server.",
    unknown: "Try again. If it fails again, reload the page.",
  },
  de: {
    profileRefused:
      "Die Person, die den Pulse-Server betreibt, findet den Grund im Log beim Start und kann das Profil korrigieren.",
    unreachable:
      "Versuch es gleich noch mal. Klappt es weiter nicht, frag die Person, die den Server betreibt.",
    notFound:
      "Es wurde vielleicht gelöscht, seit die Seite es gelesen hat. Aktualisiere die Seite.",
    notServed:
      "Dieser Pulse-Server liest diese Engine nicht mit dem Tool, das die Seite aufruft. Frag die Person, die den Server betreibt.",
    unknownBoard: "Frag die Person, die den Pulse-Server betreibt, welche Boards er zeigt.",
    engineNotSelected:
      "Wer die Seite veröffentlicht hat, kann in ihren Lesezugriffen eine der Engines angeben, die unter Details stehen.",
    unknownEngine:
      "Wer die Seite veröffentlicht hat, kann stattdessen eine der Engines angeben, die unter Details stehen.",
    unknownProcess:
      "Wer die Seite veröffentlicht hat, kann den Prozess korrigieren, den ihre Lesezugriffe nennen.",
    invalidArguments:
      "Den Grund findest du unter Details. Wer die Seite veröffentlicht hat, kann den Aufruf korrigieren.",
    unexpectedAnswer: "Wer die Seite veröffentlicht hat, kann das korrigieren.",
    notOnServer:
      "Dieser Server bietet das Tool nicht an, das die Seite aufruft. Frag die Person, die den Server betreibt.",
    failed:
      "Den Grund findest du unter Details. Versuch es noch mal oder frag die Person, die den Server betreibt.",
    unknown: "Versuch es noch mal. Klappt es wieder nicht, lade die Seite neu.",
  },
}

/**
 * `mountApp`'s words where a page names none (`pageHints`): Pulse's, which lead to the start page,
 * where the page has one (`startPage`, as every page of the web app has), else the neutral ones,
 * so no page sends its reader to a start page it does not have.
 */
export function defaultPageHints(startPage: string | undefined): PageHints {
  return startPage === undefined ? NEUTRAL_PAGE_HINTS : PAGE_HINTS
}
