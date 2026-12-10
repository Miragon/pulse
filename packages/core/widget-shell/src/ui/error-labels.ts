import type { Locale } from "./host-context.js"
import { PLAN_ERROR_LABELS, type PlanErrorLabels } from "./plan-error-labels.js"

/**
 * Who failed, as a title names it: an engine (by its id where the text names one), the connection
 * a page's call went to by the name the page knows it under (`connector`, never in a chat), or a
 * source nothing names.
 */
export type ErrorSource =
  { type: "engine"; id?: string } | { type: "connector"; name: string } | { type: "unknown" }

export interface ErrorKindLabels {
  title: (p: { source: string; status: string }) => string
  /**
   * What you can do. A chat's words may send the reader to the chat; a page that posts to no chat
   * (a host whose `followUp` is not `chat`) says them in its own words where a kind's would
   * (`PAGE_HINTS`, which its host brings), so a chat's bundle carries none of a page's.
   */
  hint: (p: { source: ErrorSource["type"] }) => string
}

/**
 * Checked branch by branch by the catalog text and glossary tests in `kit-words.test.ts`, with a
 * page's hints (`page-hints.ts`). A write's plan that ran nothing has its words apart
 * (`plan-error-labels.ts`).
 */
export interface ErrorLabels extends PlanErrorLabels {
  /** The source as the subject of a title, sentence-initial. */
  source: (p: { source: ErrorSource }) => string
  /** The HTTP status as a title suffix (" (HTTP 503)"). */
  status: (p: { status: number }) => string
  profileRefused: ErrorKindLabels
  readOnly: ErrorKindLabels
  notServed: ErrorKindLabels
  signedOut: ErrorKindLabels
  unknownBoard: ErrorKindLabels
  boardRefused: ErrorKindLabels
  engineNotSelected: ErrorKindLabels
  unknownEngine: ErrorKindLabels
  unknownProcess: ErrorKindLabels
  invalidArguments: ErrorKindLabels
  otherConnector: ErrorKindLabels
  /** An answer the page cannot show, its `source` the one that sent it (the subject of its title). */
  unexpectedAnswer: ErrorKindLabels
  /**
   * An engine the server cannot read as it is set up: a URL that is no REST API root, a cluster's
   * version or storage, a credential. Its hint names none of them: Details says which, and who
   * fixes it, whoever runs the server or the engine.
   */
  misconfigured: ErrorKindLabels
  unreachable: ErrorKindLabels
  timeout: ErrorKindLabels
  notOnServer: ErrorKindLabels
  unauthorized: ErrorKindLabels
  forbidden: ErrorKindLabels
  /** A write refused in its target's state: why, and what to do instead, are under Details. */
  rejected: ErrorKindLabels
  notFound: ErrorKindLabels
  failed: ErrorKindLabels
  unknown: ErrorKindLabels
  /**
   * A write whose answer never came (timeout, lost connection): it may have gone through. Every
   * place that words its failure says it in place of the kind's hint (the toast, the write's dialog,
   * the line at its control), so none of them says to try again at once.
   */
  mayHaveApplied: () => string
  /** A toast has no "Details": these words never point there and carry the reason themselves. */
  toast: {
    reason: (p: { title: string; reason: string }) => string
    failedHint: () => string
  }
}

/** A reason as a quotation ends without its own full stop; the sentence's comes after the quote. */
const unstop = (reason: string) => reason.replace(/[.\s]+$/, "")

const EN: ErrorLabels = {
  source: ({ source }) =>
    source.type === "connector"
      ? source.name
      : source.type === "engine"
        ? source.id
          ? `Engine ${source.id}`
          : "The engine"
        : "The data source",
  status: ({ status }) => ` (HTTP ${status})`,
  profileRefused: {
    title: ({ source }) => `${source} cannot be used: its profile is refused`,
    hint: () =>
      "Whoever runs this server finds the reason in its log at startup and can fix the profile. Until then, pick another engine.",
  },
  readOnly: {
    title: ({ source }) => `${source} is read-only on this server`,
    hint: () =>
      "Its profile allows reads only, so nothing was changed. Ask whoever runs this server if you need to change something there.",
  },
  // Neutral: the words name no dialect, the server's text under Details does.
  notServed: {
    title: () => "This view doesn't read this engine",
    hint: () => "Pulse shows it here on boards. Ask in the chat about it or its boards.",
  },
  signedOut: {
    title: () => "You're signed out",
    hint: () => "Sign in again to see the current state.",
  },
  unknownBoard: {
    title: () => "This board isn't on this server",
    hint: () => "Ask in the chat which boards this server shows.",
  },
  boardRefused: {
    title: () => "This board can't be shown: its file gives no board",
    hint: () =>
      "Its problems are under Details and in the server's log at startup. Ask whoever runs this server to fix the file.",
  },
  // The server's text under Details names the engines it has.
  engineNotSelected: {
    title: () => "No engine is selected",
    hint: () => "This server has several engines and no default one. Pick one of them.",
  },
  unknownEngine: {
    title: () => "This engine isn't on this server",
    hint: () => "The engines it has are under Details. Pick one of them.",
  },
  unknownProcess: {
    title: () => "This process isn't deployed on the engine",
    hint: () => "Check the process, or pick another engine.",
  },
  invalidArguments: {
    title: () => "The server refused this request",
    hint: () => "You'll find the reason under Details. Ask in the chat to try it another way.",
  },
  // A caller's own refusal, so no source: the connector it names is under Details.
  otherConnector: {
    title: () => "This view reads only its own server",
    hint: () =>
      "The data it needs is on another server, which it can't reach from here. Ask whoever runs this server.",
  },
  unexpectedAnswer: {
    title: ({ source }) => `${source} sent an unexpected answer`,
    hint: () => "Ask in the chat about the data instead.",
  },
  misconfigured: {
    title: ({ source, status }) => `${source} is misconfigured${status}`,
    hint: () =>
      "You'll find what to change under Details. Ask whoever runs this server or the engine to fix it.",
  },
  unreachable: {
    title: ({ source, status }) => `${source} is unreachable${status}`,
    hint: ({ source }) =>
      source === "engine"
        ? "Check that the engine is running, or pick another engine."
        : "Check the connection, then try again.",
  },
  timeout: {
    title: ({ source }) => `${source} did not respond in time`,
    hint: ({ source }) =>
      source === "engine"
        ? "Try again in a moment. If it keeps happening, the engine may be under heavy load."
        : "Try again in a moment.",
  },
  notOnServer: {
    title: () => "This data isn't available on this server",
    hint: () => "The module behind it isn't active here. Ask in the chat what you can do instead.",
  },
  unauthorized: {
    title: ({ source, status }) => `${source} rejected the server's credentials${status}`,
    hint: () => "Ask whoever runs this server to check its credentials.",
  },
  forbidden: {
    title: ({ source, status }) => `${source} denied access${status}`,
    hint: () =>
      "The server's account lacks the permission for this. Ask whoever runs the server to check it.",
  },
  rejected: {
    title: ({ status }) => `The change was refused${status}`,
    hint: () => "You'll find why and what to do instead under Details.",
  },
  ...PLAN_ERROR_LABELS.en,
  notFound: {
    title: () => "This entry no longer exists",
    hint: () => "It may have ended or been deleted. Go back to the list, or try again.",
  },
  failed: {
    title: ({ source, status }) => `${source} reported an error${status}`,
    hint: () => "You'll find the reason under Details. Try again, or ask in the chat.",
  },
  unknown: {
    title: () => "Something went wrong",
    hint: () => "Try again. If it fails again, ask in the chat.",
  },
  mayHaveApplied: () => "It may have worked anyway. Check the current state before you try again.",
  toast: {
    reason: ({ title, reason }) => `${title}: “${unstop(reason)}”.`,
    failedHint: () => "Try again, or ask in the chat.",
  },
}

const DE: ErrorLabels = {
  source: ({ source }) =>
    source.type === "connector"
      ? source.name
      : source.type === "engine"
        ? source.id
          ? `Die Engine ${source.id}`
          : "Die Engine"
        : "Die Datenquelle",
  status: ({ status }) => ` (HTTP ${status})`,
  profileRefused: {
    title: ({ source }) => `${source} ist nicht nutzbar: ihr Profil ist abgelehnt`,
    hint: () =>
      "Die Person, die den Server betreibt, findet den Grund im Log beim Start und kann das Profil korrigieren. Wähl bis dahin eine andere Engine.",
  },
  readOnly: {
    title: ({ source }) => `${source} ist auf diesem Server nur lesbar`,
    hint: () =>
      "Das Profil dieser Engine erlaubt nur Lesezugriffe, darum hat sich nichts geändert. Bitte die Person, die den Server betreibt, wenn du dort etwas ändern musst.",
  },
  notServed: {
    title: () => "Diese Ansicht liest diese Engine nicht",
    hint: () => "Pulse zeigt sie hier auf Boards. Frag im Chat nach ihr oder ihren Boards.",
  },
  signedOut: {
    title: () => "Du bist abgemeldet",
    hint: () => "Melde dich erneut an, um den aktuellen Stand zu sehen.",
  },
  unknownBoard: {
    title: () => "Dieses Board gibt es auf diesem Server nicht",
    hint: () => "Frag im Chat, welche Boards dieser Server zeigt.",
  },
  boardRefused: {
    title: () => "Dieses Board lässt sich nicht zeigen: seine Datei ergibt kein Board",
    hint: () =>
      "Die Probleme stehen unter Details und im Log des Servers beim Start. Bitte die Person, die den Server betreibt, die Datei zu korrigieren.",
  },
  engineNotSelected: {
    title: () => "Es ist keine Engine ausgewählt",
    hint: () => "Dieser Server hat mehrere Engines und keine voreingestellte. Wähl eine davon.",
  },
  unknownEngine: {
    title: () => "Diese Engine gibt es auf diesem Server nicht",
    hint: () => "Die Engines, die er hat, stehen unter Details. Wähl eine davon.",
  },
  unknownProcess: {
    title: () => "Dieser Prozess ist auf der Engine nicht bereitgestellt",
    hint: () => "Prüf den Prozess oder wähl eine andere Engine.",
  },
  invalidArguments: {
    title: () => "Der Server hat diese Anfrage abgelehnt",
    hint: () => "Den Grund findest du unter Details. Frag im Chat nach einem anderen Weg.",
  },
  otherConnector: {
    title: () => "Diese Ansicht liest nur ihren eigenen Server",
    hint: () =>
      "Die Daten, die sie braucht, liegen auf einem anderen Server, den sie von hier aus nicht erreicht. Frag die Person, die diesen Server betreibt.",
  },
  unexpectedAnswer: {
    title: ({ source }) => `${source} hat eine unerwartete Antwort geschickt`,
    hint: () => "Frag stattdessen im Chat nach den Daten.",
  },
  misconfigured: {
    title: ({ source, status }) => `${source} ist falsch eingerichtet${status}`,
    hint: () =>
      "Was zu ändern ist, findest du unter Details. Bitte die Person, die den Server oder die Engine betreibt, das zu korrigieren.",
  },
  unreachable: {
    title: ({ source, status }) => `${source} ist nicht erreichbar${status}`,
    hint: ({ source }) =>
      source === "engine"
        ? "Prüf, ob die Engine läuft, oder wähl eine andere Engine."
        : "Prüf die Verbindung und versuch es noch mal.",
  },
  timeout: {
    title: ({ source }) => `${source} antwortet nicht rechtzeitig`,
    hint: ({ source }) =>
      source === "engine"
        ? "Versuch es gleich noch mal. Passiert das öfter, ist die Engine vielleicht stark ausgelastet."
        : "Versuch es gleich noch mal.",
  },
  notOnServer: {
    title: () => "Diese Daten gibt es auf diesem Server nicht",
    hint: () =>
      "Das zuständige Modul ist hier nicht aktiv. Frag im Chat, was du stattdessen tun kannst.",
  },
  unauthorized: {
    title: ({ source, status }) => `${source} lehnt die Zugangsdaten des Servers ab${status}`,
    hint: () => "Bitte die Person, die den Server betreibt, die Zugangsdaten zu prüfen.",
  },
  forbidden: {
    title: ({ source, status }) => `${source} verweigert den Zugriff${status}`,
    hint: () =>
      "Dem Konto des Servers fehlt dafür die Berechtigung. Bitte die Person, die den Server betreibt, das zu prüfen.",
  },
  rejected: {
    title: ({ status }) => `Die Änderung wurde abgelehnt${status}`,
    hint: () => "Warum und was du stattdessen tun kannst, findest du unter Details.",
  },
  ...PLAN_ERROR_LABELS.de,
  notFound: {
    title: () => "Diesen Eintrag gibt es nicht mehr",
    hint: () =>
      "Er wurde vielleicht beendet oder gelöscht. Geh zurück zur Liste oder versuch es noch mal.",
  },
  failed: {
    title: ({ source, status }) => `${source} meldet einen Fehler${status}`,
    hint: () => "Den Grund findest du unter Details. Versuch es noch mal oder frag im Chat nach.",
  },
  unknown: {
    title: () => "Das hat nicht geklappt",
    hint: () => "Versuch es noch mal. Klappt es wieder nicht, frag im Chat nach.",
  },
  mayHaveApplied: () =>
    "Vielleicht hat es trotzdem geklappt. Prüf den aktuellen Stand, bevor du es noch mal versuchst.",
  toast: {
    reason: ({ title, reason }) => `${title}: „${unstop(reason)}“.`,
    failedHint: () => "Versuch es noch mal oder frag im Chat nach.",
  },
}

export const ERROR_LABELS: Readonly<Record<Locale, ErrorLabels>> = { en: EN, de: DE }
