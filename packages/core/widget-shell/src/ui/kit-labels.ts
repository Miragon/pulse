import type { HandOffAction } from "./hand-off-button.js"
import { resolveLanguage, type Locale } from "./host-context.js"

/** The kit ships no catalog, so its components' few defaults come from here; props override. */
export interface KitLabels {
  loadingView: string
  retry: string
  /** `useDetailView`'s stale notice. */
  refreshFailed: string
  refreshStale: string
  askAiDefault: string
  openInVendor: (vendor: string | undefined) => string
  opensInNewTab: (label: string) => string
  handOff: Readonly<Record<HandOffAction, string>>
  /**
   * A control of a row named by its row, the control's own words first ("Find the cause (Instance
   * ORD-1)"), so the same control in every row is told apart.
   */
  about: (action: string, row: string) => string
  copyId: (id: string) => string
  idCopied: string
  copyFailed: string
  copyFailedHint: string
  /** A row's copy (Ctrl or Cmd with C, `ListRow`) of what is no id, by its name ("Incident message"). */
  copiedOf: (label: string) => string
  copyFailedOf: (label: string) => string
  /**
   * A row's copy that failed: where to copy it by hand. A row shows its id short, so the hint sends
   * the reader to the view the row opens, which shows it whole.
   */
  rowCopyFailedHint: string
  /** A text block's copy that failed (`TextBlock`): its text is now selected, to copy by hand. */
  textCopyFailedHint: string
  /** A hand-off where the host posts to no chat: its prompt, copied for a chat of the user's own. */
  copyPrompt: (handOff: string) => string
  promptCopied: string
  promptCopyFailed: string
  promptCopyFailedHint: string
  fullId: string
  working: string
  rowsShown: (p: { shown: string; total: string }) => string
  showAll: string
  showMore: string
  /**
   * The view frame (`ViewFrame`): its waiting, cancel, error and toolbar words. `slowHint` and
   * `viewMissing` say to ask in the chat; a page that posts to no chat shows `pageSlowHint` and
   * `pageViewMissing`, which say to reload it. `cancelled` and `viewArgumentsMissing` are a chat's
   * alone: a page cancels no call and always knows its view's arguments.
   */
  slowHint: string
  pageSlowHint: string
  cancelled: string
  viewErrorTitle: string
  /**
   * The host passed no arguments of the call, so the view can't load itself: under
   * `viewErrorTitle`, and under a failed call, which then offers no Try again.
   */
  viewArgumentsMissing: string
  viewMissing: string
  pageViewMissing: string
  viewCrashed: string
  enterFullscreen: string
  exitFullscreen: string
  reloadedAt: (time: string) => string
  /** The link of a page's refused start to its start page (`ViewHost.startPage`). */
  toStartPage: string
}

const LABELS: Record<Locale, KitLabels> = {
  en: {
    loadingView: "Loading view…",
    retry: "Try again",
    refreshFailed: "Couldn't refresh this view",
    refreshStale: "You're seeing the last loaded state.",
    askAiDefault: "Analyze in chat",
    openInVendor: (vendor) => (vendor ? `Open in ${vendor}` : "Open in engine cockpit"),
    opensInNewTab: (label) => `${label} (opens in a new tab)`,
    handOff: {
      assess: "Assess in chat",
      findCause: "Find cause in chat",
      explainError: "Explain error in chat",
      planFix: "Plan a fix in chat",
      draftTicket: "Draft ticket in chat",
      explainTimeline: "Explain timeline in chat",
      explainDuration: "Explain duration in chat",
      checkVariables: "Check variables in chat",
      explainDiagram: "Explain state in chat",
      checkHealth: "Check health in chat",
      analyzeFailures: "Analyze failures in chat",
      prioritize: "Prioritize in chat",
    },
    about: (action, row) => `${action} (${row})`,
    copyId: (id) => `Copy ${id}`,
    idCopied: "ID copied",
    copyFailed: "Couldn't copy the ID",
    copyFailedHint: "The full ID is now selected. Copy it yourself.",
    copiedOf: (label) => `${label} copied`,
    copyFailedOf: (label) => `${label} not copied`,
    rowCopyFailedHint: "Open the row and copy it from its view.",
    textCopyFailedHint: "The text is now selected. Copy it yourself.",
    copyPrompt: (handOff) => `Copy prompt: ${handOff}`,
    promptCopied: "Prompt copied. Paste it into your chat.",
    promptCopyFailed: "Couldn't copy the prompt",
    promptCopyFailedHint:
      "This page can't write to the clipboard. Allow it in your browser and try again.",
    fullId: "Full ID",
    working: "Working…",
    rowsShown: ({ shown, total }) => `${shown} of ${total} shown`,
    showAll: "Show all",
    showMore: "Show more",
    slowHint: "This is taking longer than usual. If nothing happens, ask in the chat again.",
    pageSlowHint: "This is taking longer than usual. If nothing happens, reload the page.",
    cancelled: "Cancelled. Ask in the chat to open this view again.",
    viewErrorTitle: "This view couldn't be loaded",
    viewArgumentsMissing:
      "The chat didn't pass on what this view shows, so it can't load it itself. Ask in the chat to open it again.",
    viewMissing: "This app can't show this view. Ask in the chat to open it again.",
    pageViewMissing: "This page can't show this view. Reload the page to open it again.",
    viewCrashed: "This element couldn't be displayed.",
    enterFullscreen: "Fullscreen",
    exitFullscreen: "Exit fullscreen",
    reloadedAt: (time) => `Reloaded at ${time}`,
    toStartPage: "Go to the start page",
  },
  de: {
    loadingView: "Ansicht wird geladen…",
    retry: "Erneut versuchen",
    refreshFailed: "Die Ansicht konnte nicht aktualisiert werden",
    refreshStale: "Du siehst den zuletzt geladenen Stand.",
    askAiDefault: "Im Chat analysieren",
    openInVendor: (vendor) => (vendor ? `In ${vendor} öffnen` : "Im Engine-Cockpit öffnen"),
    opensInNewTab: (label) => `${label}, öffnet in neuem Tab`,
    handOff: {
      assess: "Im Chat bewerten",
      findCause: "Ursache im Chat klären",
      explainError: "Fehler im Chat erklären",
      planFix: "Behebung im Chat planen",
      draftTicket: "Ticket im Chat entwerfen",
      explainTimeline: "Verlauf im Chat erklären",
      explainDuration: "Dauer im Chat erklären",
      checkVariables: "Variablen im Chat prüfen",
      explainDiagram: "Zustand im Chat erklären",
      checkHealth: "Zustand im Chat prüfen",
      analyzeFailures: "Fehler im Chat analysieren",
      prioritize: "Im Chat priorisieren",
    },
    about: (action, row) => `${action} (${row})`,
    copyId: (id) => `${id} kopieren`,
    idCopied: "ID kopiert",
    copyFailed: "Die ID ließ sich nicht kopieren",
    copyFailedHint: "Die ganze ID ist jetzt markiert. Kopier sie selbst.",
    copiedOf: (label) => `${label} kopiert`,
    copyFailedOf: (label) => `${label} nicht kopiert`,
    rowCopyFailedHint: "Öffne die Zeile und kopier sie aus ihrer Ansicht.",
    textCopyFailedHint: "Der Text ist jetzt markiert. Kopier ihn selbst.",
    copyPrompt: (handOff) => `Prompt kopieren: ${handOff}`,
    promptCopied: "Prompt kopiert. Füg ihn in deinen Chat ein.",
    promptCopyFailed: "Der Prompt ließ sich nicht kopieren",
    promptCopyFailedHint:
      "Die Seite darf nicht in die Zwischenablage schreiben. Erlaub es im Browser und versuch es noch mal.",
    fullId: "Ganze ID",
    working: "Wird ausgeführt…",
    rowsShown: ({ shown, total }) => `${shown} von ${total} angezeigt`,
    showAll: "Alle anzeigen",
    showMore: "Mehr anzeigen",
    slowHint: "Das dauert länger als üblich. Wenn nichts passiert, frag im Chat noch mal nach.",
    pageSlowHint: "Das dauert länger als üblich. Wenn nichts passiert, lade die Seite neu.",
    cancelled: "Abgebrochen. Frag im Chat noch mal nach dieser Ansicht.",
    viewErrorTitle: "Die Ansicht konnte nicht geladen werden",
    viewArgumentsMissing:
      "Der Chat hat nicht übergeben, was die Ansicht zeigt, darum kann sie sich nicht selbst laden. Frag im Chat noch mal nach ihr.",
    viewMissing: "Diese App kann die Ansicht nicht anzeigen. Frag im Chat noch mal nach ihr.",
    pageViewMissing:
      "Diese Seite kann die Ansicht nicht anzeigen. Lade die Seite neu, um sie noch mal zu öffnen.",
    viewCrashed: "Dieses Element konnte nicht angezeigt werden.",
    enterFullscreen: "Vollbild",
    exitFullscreen: "Vollbild verlassen",
    reloadedAt: (time) => `Neu geladen um ${time} Uhr`,
    toStartPage: "Zur Startseite",
  },
}

export function kitLabels(locale: string | undefined): KitLabels {
  return LABELS[resolveLanguage(locale)]
}

export const KIT_LABELS: Readonly<Record<Locale, KitLabels>> = LABELS
